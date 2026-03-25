# 🧠 Alpha Engine Pro — vNext (CRYPTO + ETFs · CORE · Aggressive)
# Build time: 2025-08-28
#
# - Core-Whitelist (Spot): BTC, ETH, SOL, BNB, XRP, ADA, DOGE, LINK, TRX, AVAX
# - Crypto-ETFs/Trusts (USD-listed): GBTC, IBIT, FBTC, ARKB, BITO, ETHR, BTF
# - Ranking+Allocator über beide Gruppen, gemeinsame Orders/Reports
# - Aggressiveres Profil NUR via Presets/Config (Engine-Logik unverändert)
# - ATR-Stops, dynamische R:R, Budget-sichere Orders
#
# ⚠️ Hinweis: ETFs sind hier absichtlich USD-gelistet, um FX-Konflikte zu vermeiden.
#    (DE/CH-Listings in EUR/CHF würden eine FX-Behandlung je Ticker erfordern.)

import os, math, warnings, numpy as np, pandas as pd
warnings.filterwarnings("ignore")
pd.set_option("display.width", 140)
pd.set_option("display.max_columns", 40)
pd.set_option("display.float_format", lambda x: f"{x:,.4f}")

# ======================
# 00 — Config
# ======================

# User Settings
ACCOUNT_VALUE_EUR = 10_000
BASE_PRESET       = "GROW24"         # CHILL16 | BAL20 | GROW24  (aggressiver Default)
MODE              = "CRYPTO_PLUS_ETF"
TOP_CRYPTOS       = 10               # Auswahl aus CRYPTO_CORE
TOP_ETFS          = 7                # Auswahl aus CRYPTO_ETFS

# Allocation / Orders (mehr Risiko durch höhere Konzentration)
ROUND_THRESHOLD   = 0.5
MAX_POS_PCT       = 0.30             # von 20% → 30% (mehr Konzentration möglich)
CASH_BUFFER_EUR   = 50.0
MIN_TRADE_EUR     = 25.0

# Liquidity filters
ADV_MIN_CRYPTO    = 10_000_000       # ADV 20d $-Volumen
ADV_MIN_ETF       = 2_000_000        # ETFs oft niedriger als Largecaps
MIN_PRICE_USD     = 0.10             # Mindestpreis in USD

# Costs
TC_BPS            = 4                # Turnover-Kosten (Modellschicht)
SLIPPAGE_BPS      = 8                # Entry/Exit-Schätzung
FEE_PER_TRADE_EUR = 0.00             # pauschal je Orderzeile

# Reviews
REVIEW_BDAYS      = 20

# Current holdings
CURRENT_SHARES = {}

# Core-Whitelist (Yahoo: TICKER-USD)
CRYPTO_CORE = [
    "BTC-USD","ETH-USD","SOL-USD","BNB-USD","XRP-USD",
    "ADA-USD","DOGE-USD","LINK-USD","TRX-USD","AVAX-USD"
]

# USD-listed Crypto ETFs/Trusts (Yahoo Ticker)
CRYPTO_ETFS = [
    "GBTC","IBIT","FBTC","ARKB","BITO","EFUT","BTF"
]

print("✅ Crypto+ETF Aggressive Config geladen.")

# ======================
# 10 — Data
# ======================

import contextlib
from pandas.tseries.offsets import BDay
from datetime import datetime
from IPython.display import display, HTML

try:
    import yfinance as yf
except Exception:
    import sys, subprocess
    subprocess.run([sys.executable,"-m","pip","install","-q","yfinance"], check=True)
    import yfinance as yf

def yf_safe_download(tickers, *, start=None, end=None, period=None,
                     interval="1d", auto_adjust=True, group_by="ticker",
                     progress=False, tries=3):
    # Resilient download
    if isinstance(tickers, str): tickers = [tickers]
    dropped=set(); df=None
    plan=[]
    if period: plan.append(dict(period=period))
    if start or end: plan.append(dict(start=start,end=end))
    if not plan: plan.append(dict(period="2y"))
    for _ in range(tries):
        for args in plan:
            with contextlib.suppress(Exception):
                df = yf.download(
                    tickers, auto_adjust=auto_adjust, group_by=group_by,
                    progress=progress, interval=interval, **args
                )
                if isinstance(df.columns, pd.MultiIndex):
                    keep=[]
                    for t in tickers:
                        if t in df.columns.get_level_values(0):
                            sub=df[t].dropna(how="all")
                            if not sub.empty: keep.append(t)
                            else: dropped.add(t)
                        else: dropped.add(t)
                    cols=[c for c in df.columns if c[0] in keep]
                    df=df[cols]; return df,dropped
                else:
                    if df.dropna(how="all").empty: dropped.add(tickers[0])
                    else: return df,dropped
    return pd.DataFrame(), set(tickers)

def fetch_ohlc(tickers, period="2y"):
    df_all,_ = yf_safe_download(tickers, period=period, auto_adjust=False, group_by="ticker", progress=False)
    out={} 
    if isinstance(df_all.columns, pd.MultiIndex):
        for t in tickers:
            if t in df_all.columns.get_level_values(0):
                out[t]=df_all[t].dropna(how="all")
    else:
        if not df_all.empty: out[tickers[0]]=df_all.dropna(how="all")
    return out

def price_series(df):
    if df is None or df.empty: return pd.Series(dtype=float)
    if "Adj Close" in df.columns: return df["Adj Close"].ffill()
    if "Close" in df.columns:     return df["Close"].ffill()
    return df.iloc[:,-1].ffill()

def last_close_for_tickers(tickers, period="5d"):
    df,_=yf_safe_download(tickers,period=period,auto_adjust=True,group_by="ticker",progress=False)
    prices={}
    if isinstance(df.columns,pd.MultiIndex):
        for t in tickers:
            if t in df.columns.get_level_values(0):
                sub=df[t]; col="Adj Close" if "Adj Close" in sub.columns else "Close"
                if not sub.empty:
                    prices[t]=float(sub[col].ffill().iloc[-1])
    else:
        if not df.empty:
            col="Adj Close" if "Adj Close" in df.columns else "Close"
            prices[tickers[0]]=float(df[col].ffill().iloc[-1])
    return prices

def fetch_fx_eurusd():
    try:
        fx=yf.download("EURUSD=X",period="5d",auto_adjust=True,progress=False)
        col="Adj Close" if "Adj Close" in fx.columns else "Close"
        val=float(fx[col].ffill().iloc[-1])
        return val if np.isfinite(val) and val>0 else 1.0
    except Exception:
        return 1.0

def atr20(df):
    need={"High","Low","Close"}
    if df is None or df.empty or not need.issubset(df.columns): return np.nan
    d=df[list(need)].copy(); d["pc"]=d["Close"].shift(1)
    tr=pd.concat([(d["High"]-d["Low"]).abs(),
                  (d["High"]-d["pc"]).abs(),
                  (d["Low"]-d["pc"]).abs()],axis=1).max(axis=1)
    return float(tr.rolling(20).mean().ffill().iloc[-1]) if len(tr)>=20 else np.nan

def sharpe(p): r=p.pct_change().dropna(); return float(r.mean()/(r.std()+1e-12)*np.sqrt(365)) if len(r)>5 else 0.0
def vol(p):    r=p.pct_change().dropna(); return float(r.std()*np.sqrt(365)) if len(r)>5 else 0.0
def mom(p,look): return float(p.iloc[-1]/p.iloc[-look]-1.0) if len(p)>look else 0.0
def adv20_usd(df):
    if df is None or df.empty or not {"Close","Volume"}.issubset(df.columns): return np.nan
    dv=(df["Close"]*df["Volume"]).rolling(20).mean()
    return float(dv.ffill().iloc[-1]) if len(dv)>0 else np.nan

# ======================
# 20 — Engine (unverändert; Krypto/ETF: tdays=365)
# ======================

def kpis(eq: pd.Series, ret: pd.Series, tdays=365) -> pd.DataFrame:
    r = pd.Series(ret).dropna().values
    pnl = float(eq.iloc[-1] - eq.iloc[0]) if len(eq)>0 else 0.0
    mu  = float(np.mean(r) * tdays) if len(r)>0 else 0.0
    sd  = float(np.std(r) * np.sqrt(tdays) + 1e-12)
    dn  = float(np.std(r[r < 0]) * np.sqrt(tdays)) if (r < 0).any() else 0.0
    sh, so = (mu/sd if sd>0 else 0.0), (mu/(dn+1e-12) if dn>0 else 0.0)
    s = eq.values.astype(float) if len(eq)>0 else np.array([1.0])
    peak=s[0]; mdd=0.0
    for x in s: peak=max(peak,x); mdd=min(mdd, x/peak-1.0)
    yrs = max((len(eq)-1)/tdays,1e-9)
    cagr = float((eq.iloc[-1]/eq.iloc[0])**(1/yrs)-1.0) if len(eq)>1 else 0.0
    cal = (cagr/abs(mdd)) if mdd<0 else float("inf")
    win = float((pd.Series(ret) > 0).mean()) if len(ret)>0 else 0.0
    return pd.DataFrame([{
        "PnL": pnl,"Sharpe": sh,"Sortino": so,"Vol_ann": sd,"MaxDD_pct": mdd,
        "CAGR": cagr,"Calmar": cal,"WinRate": win,"Steps": len(eq)
    }])


def perf_breakdown(eq: pd.Series):
    horizons = {
        "1d": 1,
        "1w": 5,
        "1m": 21,
        "1y": 252,
        "3y": 252*3,
        "5y": 252*5,
    }
    out=[]
    for label,days in horizons.items():
        if len(eq) > days:
            ret = eq.iloc[-1]/eq.iloc[-days]-1
            out.append({"Horizon":label,"Return_%":round(ret*100,2)})
    return pd.DataFrame(out)

def hermetic_resonance_v2(series: pd.Series, bands=((5,8,13),(21,34),(55,89,144)), minlen=240):
    s = pd.Series(series).dropna()
    if len(s) < minlen:
        return {"score":0.0,"phase_bias":0.0,"bands":{}}
    x = s.values - np.mean(s.values); t = np.arange(len(x))
    score_total=0.0; phase_bias=0.0; bands_out={}
    for band in bands:
        e=b=0.0
        for p in band:
            w=2*np.pi/p; cs=np.cos(w*t); sn=np.sin(w*t)
            a=(2/len(x))*np.dot(x, cs); b1=(2/len(x))*np.dot(x, sn)
            amp=np.sqrt(a*a+b1*b1); ph=np.arctan2(b1,a)
            e += amp; b += amp*np.cos(ph)
        if e>0: bands_out[str(band)]={"energy":float(e),"phase_bias":float(b/e)}
        score_total += e; phase_bias += b
    if score_total>0: phase_bias /= score_total
    return {"score": float(score_total/max(1e-9,np.std(x))),
            "phase_bias": float(phase_bias), "bands":bands_out}

class TrustTracker:
    def __init__(self, alpha=0.03):
        self.alpha = alpha; self.trust=0.5
    def update(self, sharpe_proxy: float, hitrate: float, memory_bias: float=0.0):
        metric=0.6*np.tanh(sharpe_proxy)+0.4*(hitrate-0.5)*2.0+0.2*memory_bias
        metric=(metric+1)/2
        self.trust=(1-self.alpha)*self.trust+self.alpha*np.clip(metric,0,1)
        return float(self.trust)
    def aggro(self): return float(2*self.trust - 1)

TRUST=TrustTracker(alpha=0.03)

def apply_aggro_to_params(params: dict, aggro: float, fl_init=0.16, fl_grow=0.0003):
    out=dict(params)
    tv=out["TARGET_VOL"]*(1.0+fl_init*aggro)
    sc=out["SCALE_CAP"]*(1.0+0.5*fl_init*aggro)
    out["TARGET_VOL"]=float(np.clip(tv,0.08,0.70))   # erlaubt etwas mehr Zielvol
    out["SCALE_CAP"]=float(np.clip(sc,1.2,1.60))     # Leverage-Cap erhöht
    out["FL_GROW"]=fl_grow
    return out

class RegimeAutopilotV2:
    def __init__(self): self.state="GROW24"; self.cooldown=0   # Start aggressiver
    def _features(self, RET: pd.DataFrame, eq=None):
        port=RET.mean(axis=1)
        vol=float(port.rolling(20).std().dropna().tail(1).values*np.sqrt(365) or 0)
        trend_share=float((RET.rolling(100).sum()>0).mean(axis=1).tail(1).values or 0.5)
        dd=0.0
        if eq is not None and len(eq)>10: dd=float((eq/eq.cummax()-1.0).tail(1).values or 0.0)
        return vol, trend_share, dd
    def decide(self, RET: pd.DataFrame, herm: dict, eq=None):
        vol, ts, dd=self._features(RET, eq)
        score=float(herm.get("score",0.0)); phase=float(herm.get("phase_bias",0.0))
        low, mid, hi=0.35,0.55,0.90   # hi leicht höher → länger aggressiv
        if self.cooldown>0: self.cooldown-=1
        nxt=self.state
        if dd<-0.38 or vol>hi: nxt="CHILL16"   # DD-Schwelle leicht tiefer
        elif vol<low and ts>0.65 and phase>=0: nxt="GROW24"
        elif vol<mid and ts>0.55: nxt="BAL20"
        if score>4.0 and phase>0 and self.cooldown==0:
            if nxt=="CHILL16": nxt="BAL20"
            elif nxt=="BAL20": nxt="GROW24"
        chg=(nxt!=self.state)
        if chg: self.cooldown=20; self.state=nxt
        return nxt, {"vol":vol,"trend_share":ts,"dd":dd,"herm_score":score,"herm_phase":phase,"changed":chg}

AUTOPILOT=RegimeAutopilotV2()

# Aggressivere Presets (nur Parameter; Engine bleibt unverändert)
PRESETS={
    "CHILL16":{"TDAYS":365,"VOL_LOOK":40,"TARGET_VOL":0.18,"SCALE_CAP":1.10,"CB":[(-0.18,0.9),(-0.28,0.75),(-0.40,0.60)],"TC_BPS":TC_BPS,"FUNDING":0.00,"W_MAX":0.55},
    "BAL20":{"TDAYS":365,"VOL_LOOK":40,"TARGET_VOL":0.24,"SCALE_CAP":1.35,"CB":[(-0.18,0.9),(-0.28,0.75),(-0.40,0.60)],"TC_BPS":TC_BPS,"FUNDING":0.00,"W_MAX":0.58},
    "GROW24":{"TDAYS":365,"VOL_LOOK":40,"TARGET_VOL":0.30,"SCALE_CAP":1.50,"CB":[(-0.18,0.9),(-0.28,0.75),(-0.40,0.60)],"TC_BPS":TC_BPS,"FUNDING":0.00,"W_MAX":0.60},
}

PREDATOR_PRESETS={
    "turtle":{"TARGET_VOL":0.18,"SCALE_CAP":1.10},
    "shark":{"TARGET_VOL":0.22,"SCALE_CAP":1.20},
    "tiger":{"TARGET_VOL":0.28,"SCALE_CAP":1.30},
    "trex":{"TARGET_VOL":0.32,"SCALE_CAP":1.40},
    "kraken":{"TARGET_VOL":0.38,"SCALE_CAP":1.50},
}

def choose_predator_mode(trust: float, herm_score: float, vol_real: float)->str:
    if vol_real>=1.05 or trust<0.30: return "turtle"
    if vol_real>=0.85 or trust<0.40: return "shark"
    if 0.55<=vol_real<0.85: return "tiger"
    if herm_score>5.0 and trust>0.65: return "kraken"
    if herm_score>3.5 and trust>0.55: return "trex"
    return "tiger"

def _blend_predator(tuned: dict, pred: dict, w=0.5):
    out=dict(tuned)
    out["TARGET_VOL"]=float(np.clip((1-w)*tuned["TARGET_VOL"]+w*pred["TARGET_VOL"],0.08,0.80))
    out["SCALE_CAP"]=float(np.clip((1-w)*tuned["SCALE_CAP"]+w*pred["SCALE_CAP"],1.20,1.60))
    return out

def engine_core(RET: pd.DataFrame, tdays=365, vol_look=20,
                tv_grid=(0.36,0.58,0.90), cb_levels=((-0.28,0.75),(-0.38,0.55),(-0.48,0.35)),
                init_capital=100_000, scale_cap=5.0):
    RET=RET.dropna(how="all")
    iv=RET.rolling(vol_look).std()*math.sqrt(tdays)
    w_inv=1.0/iv.replace(0,np.nan)
    w=w_inv.div(w_inv.sum(axis=1),axis=0).fillna(1.0/max(1,RET.shape[1]))
    base=(RET*w).sum(axis=1)
    curv=base.rolling(vol_look).std()*math.sqrt(tdays)
    safe=curv.replace(0,np.nan)
    scale=pd.Series(1.0,index=base.index)
    for tv in tv_grid:
        scale=pd.Series(np.where(safe<tv,np.maximum(scale,(tv/safe).clip(upper=scale_cap)),scale),index=base.index).fillna(1.0)
    probe=(1.0+base*scale).cumprod()
    dd=probe/probe.cummax()-1.0
    cb=pd.Series(1.0,index=base.index)
    for th,mult in cb_levels: cb[dd<th]=np.minimum(cb[dd<th],mult)
    ret=base*scale*cb
    eq=(1.0+ret).cumprod()*init_capital
    return eq,ret,dd,w,scale

def realism_run(PX: pd.DataFrame, RET: pd.DataFrame,
                tdays=365, vol_look=40, target_vol=0.30, scale_cap=1.50,
                w_max=0.60, tc_bps=4, funding_annual=0.00,
                cb_levels=((-0.18,0.85),(-0.28,0.65),(-0.40,0.45)),
                init_capital=100_000):
    RETu=RET.dropna(how="all")
    iv=RETu.rolling(vol_look).std()*math.sqrt(tdays)
    w_inv=1.0/iv.replace(0,np.nan)
    w_raw=w_inv.div(w_inv.sum(axis=1),axis=0).fillna(1.0/max(1,RETu.shape[1]))
    w_c=w_raw.clip(upper=w_max)
    w=w_c.div(w_c.sum(axis=1),axis=0).fillna(1.0/max(1,RETu.shape[1]))
    PXa=PX.reindex(RETu.index).ffill()
    gate=pd.DataFrame(1.0,index=RETu.index,columns=RETu.columns)
    for c in RETu.columns:
        sma=PXa[c].rolling(200,min_periods=200).mean()
        below=(PXa[c]<sma).astype(float).reindex(RETu.index).fillna(0.0)
        gate[c]=1.0-0.5*below
    w=(w*gate); w=w.div(w.sum(axis=1),axis=0).fillna(1.0/max(1,RETu.shape[1]))
    base=(RETu*w).sum(axis=1)
    turnover=w.diff().abs().sum(axis=1).fillna(0.0)
    tc_cost=turnover*(tc_bps/10_000.0)
    curv=base.rolling(vol_look).std()*math.sqrt(tdays)
    lev=(target_vol/curv.replace(0,np.nan)).clip(upper=scale_cap).fillna(1.0)
    fund_d=(lev-1.0).clip(lower=0.0)*(funding_annual/tdays)
    eqp=(1.0+base*lev).cumprod()
    dd=eqp/eqp.cummax()-1.0
    cb=pd.Series(1.0,index=base.index)
    for th,mult in cb_levels: cb[dd<th]=mult
    ret=base*lev*cb - tc_cost - fund_d
    eq=(1.0+ret).cumprod()*init_capital
    dd_final=eq/eq.cummax()-1.0
    return eq,ret,dd_final,w,lev

def decide_and_run(PX, RET, last_eq=None, base_preset="GROW24", notes="", use_predator=True):
    port=RET.mean(axis=1); herm=hermetic_resonance_v2(port)
    regime,feats=AUTOPILOT.decide(RET,herm,eq=last_eq)
    base=PRESETS.get(regime,PRESETS.get(base_preset))
    trust_val=TRUST.update(sharpe_proxy=1.0,hitrate=0.55,memory_bias=0.0)
    aggro=TRUST.aggro()
    tuned=apply_aggro_to_params({"TARGET_VOL":base["TARGET_VOL"],"SCALE_CAP":base["SCALE_CAP"]},aggro)
    mode="-"
    if use_predator:
        mode=choose_predator_mode(trust_val,herm.get("score",0.0),feats["vol"])
        tuned=_blend_predator(tuned,PREDATOR_PRESETS[mode],w=0.5)
    eq_e,ret_e,dd_e,w_e,scale_e=engine_core(RET,tdays=365,vol_look=20,
        tv_grid=(tuned["TARGET_VOL"],tuned["TARGET_VOL"]*1.6,tuned["TARGET_VOL"]*2.4),
        cb_levels=[(-0.28,0.75),(-0.38,0.55),(-0.48,0.35)],scale_cap=tuned["SCALE_CAP"])
    eq_r,ret_r,dd_r,w_r,lev_r=realism_run(PX,RET,tdays=base["TDAYS"],vol_look=base["VOL_LOOK"],
        target_vol=tuned["TARGET_VOL"],scale_cap=tuned["SCALE_CAP"],w_max=base["W_MAX"],
        tc_bps=base["TC_BPS"],funding_annual=base["FUNDING"],cb_levels=base["CB"])
    return {"regime":regime,"feats":feats,"trust":trust_val,"aggro":aggro,"predator":mode,"tuned":tuned,
            "k_engine":kpis(eq_e,ret_e,tdays=365),"k_real":kpis(eq_r,ret_r,tdays=base["TDAYS"]),
            "eq_engine":eq_e,"dd_engine":dd_e,"w_engine":w_e,
            "eq_real":eq_r,"dd_real":dd_r,"w_real":w_r,"lev_real":lev_r}

# ======================
# 30 — Ranking, Universe & Prices
# ======================

def zscore(x):
    x=np.asarray(x,dtype=float); m,s=np.nanmean(x),np.nanstd(x)+1e-9
    return (x-m)/s

def rank_universe(ohlc: dict, adv_min: float, min_price: float):
    rows=[]
    for t,df in ohlc.items():
        p=price_series(df)
        if p.isna().all() or len(p)<60: continue
        lc=float(p.iloc[-1])
        if not np.isfinite(lc) or lc < min_price: 
            continue
        m6=mom(p,126); m12=mom(p,252); sh=sharpe(p); vo=vol(p)
        s200=p.rolling(200).mean().ffill().iloc[-1] if len(p)>=200 else np.nan
        adv=adv20_usd(df)
        rows.append({"ticker":t,"mom6m":m6,"mom12m":m12,"sharpe":sh,"vol":vo,"lc":lc,"sma200":s200,"adv20":adv})
    R=pd.DataFrame(rows)
    if R.empty: return R
    R=R[(R["adv20"].fillna(0)>=adv_min)|R["adv20"].isna()]
    z_m6=zscore(R["mom6m"]); z_m12=zscore(R["mom12m"]); z_sh=zscore(R["sharpe"]); z_vo=zscore(R["vol"])
    z_liq=zscore(np.log(np.clip(R["adv20"].fillna(np.nanmedian(R["adv20"].fillna(1e6))).values,1,1e12)))
    score=0.5*z_m6+0.3*z_m12+0.3*z_sh-0.2*z_vo+0.1*z_liq
    below=(R["lc"]<R["sma200"]).fillna(False).astype(int)
    score=score-0.25*below.values  # leichter Malus (aggressiver)
    R["score"]=score
    return R.sort_values("score",ascending=False).reset_index(drop=True)

def build_universe(mode="CRYPTO_PLUS_ETF", top_cryptos=10, top_etfs=7):
    if mode=="CRYPTO_PLUS_ETF":
        U = list(dict.fromkeys(CRYPTO_CORE + CRYPTO_ETFS))
        # We first rank cryptos and ETFs separately, then combine top lists:
        o_c = fetch_ohlc(CRYPTO_CORE, period="2y")
        o_e = fetch_ohlc(CRYPTO_ETFS, period="2y")
        R_c = rank_universe(o_c, ADV_MIN_CRYPTO, MIN_PRICE_USD).head(top_cryptos)
        R_e = rank_universe(o_e, ADV_MIN_ETF,    MIN_PRICE_USD).head(top_etfs)
        univ = list(R_c["ticker"]) + list(R_e["ticker"])
        # de-dup
        seen=set(); uniq=[]
        for t in univ:
            if t not in seen:
                uniq.append(t); seen.add(t)
        return uniq
    return list(dict.fromkeys(CRYPTO_CORE))

def load_prices(tickers, start="2016-01-01", end=None):
    df = yf.download(tickers, start=start, end=end, auto_adjust=True, progress=False, group_by="ticker")
    cols=[]
    if isinstance(df.columns, pd.MultiIndex):
        for t in tickers:
            if t in df.columns.get_level_values(0):
                sub=df[t]; col="Adj Close" if "Adj Close" in sub.columns else "Close"
                cols.append(sub[col].rename(t))
    else:
        if not df.empty:
            col="Adj Close" if "Adj Close" in df.columns else "Close"
            cols.append(df[col].rename(tickers[0]))
    if not cols:
        return pd.DataFrame()
    PX=pd.concat(cols, axis=1).sort_index().dropna(how="all"); PX.index.name="Date"
    return PX

def returns_from_prices(PX):
    return PX.pct_change().dropna(how="all")

# ======================
# 40 — Allocator & Orders
# ======================

def make_orders_from_weights_budgeted(res, account_eur, current_shares, fx_eurusd, round_thr=0.5):
    w_last = res["w_real"].iloc[-1]
    tickers = list(w_last.index)

    prices = last_close_for_tickers(tickers, period="5d")
    ohlc   = fetch_ohlc(tickers, period="6mo")

    usd_budget_total = float(account_eur * fx_eurusd)
    target_value_usd = {t: float(w_last[t]) * usd_budget_total for t in tickers}

    base_shares = {}; spend_usd = 0.0
    for t in tickers:
        px = float(prices.get(t, np.nan))
        if not np.isfinite(px) or px <= 0:
            base_shares[t] = 0; continue
        tgt_sh = target_value_usd[t] / px
        sh_floor = int(max(0, math.floor(tgt_sh)))
        base_shares[t] = sh_floor
        spend_usd += sh_floor * px

    left_usd = max(0.0, usd_budget_total - spend_usd)
    cands=[]
    for t in tickers:
        px = float(prices.get(t, np.nan))
        if not np.isfinite(px) or px <= 0: continue
        tgt_sh = target_value_usd[t] / px
        frac   = tgt_sh - math.floor(tgt_sh)
        pri = 0.8*frac + 0.2*float(w_last[t])
        cands.append((pri, t, px))
    cands.sort(reverse=True)
    for _, t, px in cands:
        if left_usd >= px:
            base_shares[t] += 1; left_usd -= px

    today  = pd.Timestamp.now(tz="Europe/Berlin").date()
    review = (pd.Timestamp(today) + BDay(REVIEW_BDAYS)).date()

    lines=[]
    for t in tickers:
        px = float(prices.get(t, np.nan))
        if not np.isfinite(px) or px <= 0: continue

        a20 = atr20(ohlc.get(t, pd.DataFrame())) if t in ohlc else px*0.02
        stop  = max(0.01, px - 3.0*a20)
        targ  = px + 4.0*a20

        sh_int = int(base_shares.get(t, 0))
        cur    = float(current_shares.get(t, 0))
        delta  = sh_int - cur
        action = "BUY" if delta > round_thr else ("SELL" if delta < -round_thr else "HOLD")

        slp   = (SLIPPAGE_BPS/10_000.0) * px
        entry_exec = px + (slp if action=="BUY" else -slp if action=="SELL" else 0.0)
        fee_est_eur = (FEE_PER_TRADE_EUR if sh_int!=0 else 0.0)

        upside_pct   = (targ/entry_exec - 1.0) * 100.0
        downside_pct = (stop/entry_exec - 1.0) * 100.0
        rr = (upside_pct / abs(downside_pct)) if downside_pct < 0 else np.nan

        spend_eur = (sh_int * entry_exec) / max(1e-9, fx_eurusd) + fee_est_eur

        lines.append({
            "Ticker": t,
            "Aktion": action,
            "Gewicht_%": round(100*float(w_last[t]), 2),
            "Entry_USD": round(entry_exec, 2),
            "Stop_USD":  round(stop, 2),
            "Target_USD":round(targ, 2),
            "Upside_%":  round(upside_pct, 2),
            "Downside_%":round(downside_pct, 2),
            "R:R":       round(rr, 2) if np.isfinite(rr) else np.nan,
            "Stueck": sh_int,
            "Delta_Stueck": int(round(delta)),
            "Spend_EUR": round(spend_eur, 2),
            "Fee_EUR": round(fee_est_eur,2),
            "Review_bis": str(review)
        })
    od = pd.DataFrame(lines).sort_values("Gewicht_%", ascending=False).reset_index(drop=True)

    if not od.empty:
        eur_cap = ACCOUNT_VALUE_EUR * MAX_POS_PCT
        od["Spend_EUR"] = od["Spend_EUR"].clip(upper=eur_cap)
        while float(od["Spend_EUR"].sum()) > (ACCOUNT_VALUE_EUR - CASH_BUFFER_EUR):
            i = od["Spend_EUR"].idxmax()
            if od.at[i, "Stueck"] > 0:
                fx = fetch_fx_eurusd()
                px_entry = od.at[i, "Entry_USD"]
                od.at[i, "Stueck"] -= 1
                od.at[i, "Spend_EUR"] = (od.at[i, "Stueck"] * px_entry) / max(1e-9, fx) + od.at[i,"Fee_EUR"]
                if od.at[i, "Stueck"] <= 0:
                    od.at[i, "Aktion"] = "HOLD"
            else:
                break
    return od

# ======================
# 60 — Picks, 70 — Reporting/Exports, 80 — Display
# ======================

def horizon_picks(res, PX, topn=10):
    w_last = res["w_real"].iloc[-1].copy()
    tickers = w_last.index.tolist()
    o = fetch_ohlc(tickers, period="2y")
    def score(mlook, w_sh=0.5, w_m=0.5):
        rows=[]
        for t in tickers:
            df=o.get(t)
            if df is None or df.empty: continue
            p=price_series(df)
            if len(p)<max(60,mlook+2): continue
            r=p.pct_change().dropna()
            sh=float(r.mean()/(r.std()+1e-12)*np.sqrt(365)) if len(r)>5 else 0.0
            mo=float(p.iloc[-1]/p.iloc[-mlook]-1.0)
            rows.append((t, w_sh*sh + w_m*mo))
        tmp=pd.DataFrame(rows, columns=["ticker","score"]).set_index("ticker")
        tmp["weight"]=w_last
        tmp["combo"]=0.5*tmp["score"].fillna(0)+0.5*tmp["weight"].fillna(0)
        return tmp.sort_values("combo", ascending=False).head(topn).reset_index()
    return {
        "daily":   score(21, 0.5,0.5),
        "weekly":  score(63, 0.5,0.5),
        "monthly": score(126,0.4,0.6),
        "yearly":  score(252,0.3,0.7)
    }

def report_summary(res, orders, fx, account_eur):
    total = float(orders["Spend_EUR"].sum()) if not orders.empty else 0.0
    rest  = float(account_eur - total)
    return pd.DataFrame([{
        "Datum": str(pd.Timestamp.now(tz="Europe/Berlin").date()),
        "Preset": res.get("regime", "GROW24"),
        "Depot_EUR": round(account_eur,2),
        "FX_EURUSD": round(fx,5),
        "Spend_EUR": round(total,2),
        "Rest_Cash_EUR": round(rest,2),
        "Summe_Gewicht_%": round(float(res["w_real"].iloc[-1].sum()*100),2) if "w_real" in res else np.nan
    }])

def stability_badges(picks: dict):
    dfs=[p.set_index("ticker") for p in picks.values() if not p.empty]
    if not dfs: return []
    merged=pd.concat(dfs,axis=1,keys=[k for k in picks.keys() if not picks[k].empty])
    counts=merged.notna().sum(axis=1)
    return counts[counts>=3].index.tolist()

from datetime import datetime as _dt
def export_all(tag:str,summary:pd.DataFrame,orders:pd.DataFrame,picks:dict):
    os.makedirs("daily_reports",exist_ok=True)
    ts=_dt.now().strftime("%Y%m%d_%H%M%S")
    orders.to_csv(f"daily_reports/orders_full_{tag}_{ts}.csv",index=False)
    summary.to_csv(f"daily_reports/summary_{tag}_{ts}.csv",index=False)
    for k,df in picks.items():
        df.to_csv(f"daily_reports/rank_{k}_{tag}_{ts}.csv",index=False)
    return ts

from IPython.display import HTML, display
def _mk_orders_display(orders_df):
    od=orders_df.copy()
    cols=["Ticker","Aktion","Stueck","Entry_USD","Stop_USD","Target_USD","Upside_%","Downside_%","R:R","Spend_EUR","Fee_EUR","Review_bis"]
    od=od[[c for c in cols if c in od.columns]]
    for c in ["Entry_USD","Stop_USD","Target_USD","Upside_%","Downside_%","R:R","Spend_EUR","Fee_EUR"]:
        if c in od.columns: od[c]=pd.to_numeric(od[c], errors="coerce").astype(float).round(2)
    return od

def _big_md(summary, orders, picks):
    md=[]
    md.append("# Summary"); md.append(summary.to_markdown(index=False))
    md.append("\n# Orders (Entry · Stop · Target · Upside/Downside · R:R · Fees)")
    md.append(_mk_orders_display(orders).to_markdown(index=False))
    for k,df in picks.items():
        md.append(f"\n# Top-10 {k.capitalize()} Picks"); md.append(df.to_markdown(index=False))
    return "\n".join(md)

def copy_all_display(summary, orders, picks):
    big = _big_md(summary, orders, picks)
    print(big)
    display(HTML(f"""
    <div style="font-family:system-ui;max-width:980px;margin:8px 0">
      <div style="display:flex;gap:8px;align-items:center;margin:8px 0">
        <button onclick="navigator.clipboard.writeText(document.getElementById('all_md').value)"
                style="padding:8px 12px;border:0;border-radius:8px;background:#0A84FF;color:#fff;font-weight:600;">
          📋 COPY ALL
        </button>
        <span style="color:#555">Alles kopieren & hier im Chat einfügen</span>
      </div>
      <textarea id="all_md" rows="32"
        style="width:100%;padding:10px;border:1px solid #ddd;border-radius:10px;
               font-family:ui-monospace,Menlo,Consolas,monospace;font-size:12.5px;line-height:1.25;">{big}</textarea>
    </div>
    """))

def trading_tip_report(summary, orders, picks, topk_trades=3, topk_invest=3):
    tri = stability_badges(picks)
    od = _mk_orders_display(orders)
    actionable = od.loc[orders["Aktion"].isin(["BUY","SELL"])].copy()
    if "R:R" in actionable.columns:
        actionable = actionable.sort_values(["R:R","Upside_%"], ascending=[False,False])
    tip_trades = actionable.head(topk_trades)
    tip_invest = picks.get("monthly", pd.DataFrame()).head(topk_invest)

    print("### Trading Tipp Report")
    display(summary)
    # Performance-Breakdown anzeigen
    try:
        perf = perf_breakdown(res.get("eq_real"))
        if perf is not None and not perf.empty:
            print("\n- Performance (Renditen) -")
            display(perf)
    except Exception as _e:
        print("Perf-Breakdown skipped:", _e)
    if not tip_trades.empty:
        print("\n**Top Trades (heute)**")
        display(tip_trades[["Ticker","Aktion","Entry_USD","Stop_USD","Target_USD","Upside_%","Downside_%","R:R"]])
    if not tip_invest.empty:
        print("\n**Top Investments (Monat)**")
        display(tip_invest)
    if tri:
        print("\n**Stability Badges (Tri-Confirm ≥3 Horizonte)**:", ", ".join(tri))

# ======================
# 99 — Runner (ONE-CLICK)
# ======================

def run_all(mode=MODE, base_preset=BASE_PRESET):
    tickers=build_universe(mode, top_cryptos=TOP_CRYPTOS, top_etfs=TOP_ETFS)
    print(f"🧩 Crypto+ETF Universe: {len(tickers)} tickers")
    if not tickers:
        raise ValueError("Universe leer - prüfe Listen/Filter.")

    PX = load_prices(tickers, start="2016-01-01", end=None)
    if PX is None or PX.empty:
        raise ValueError("Preis-Download fehlgeschlagen. Bitte später erneut versuchen.")
    RET= returns_from_prices(PX)
    res= decide_and_run(PX, RET, base_preset=base_preset)

    fx = fetch_fx_eurusd()
    orders = make_orders_from_weights_budgeted(res, ACCOUNT_VALUE_EUR, CURRENT_SHARES, fx, round_thr=ROUND_THRESHOLD)
    picks = horizon_picks(res, PX, topn=10)

    summary = report_summary(res, orders, fx, ACCOUNT_VALUE_EUR)
    badges = stability_badges(picks)
    if badges: print("🏅 Tri-Confirm:", badges)

    ts=export_all(mode.lower(), summary, orders, picks)
    print("✅ Run fertig · Export:", ts)

    display(summary)
    # Performance-Breakdown anzeigen
    try:
        perf = perf_breakdown(res.get("eq_real"))
        if perf is not None and not perf.empty:
            print("\n- Performance (Renditen) -")
            display(perf)
    except Exception as _e:
        print("Perf-Breakdown skipped:", _e)
    display(_mk_orders_display(orders))
    for k,df in picks.items():
        print(f"\n- {k.capitalize()} Picks -")
        display(df)

    trading_tip_report(summary, orders, picks)
    copy_all_display(summary, orders, picks)
    print("\n# Performance Breakdown")
    display(perf_breakdown(res["eq_real"]))

    return {"res":res,"orders":orders,"picks":picks,"summary":summary}

print("✅ Crypto+ETF Aggressive Module ready. Run the bottom cell to execute alles.")

if __name__ == "__main__":
    out = run_all(mode=MODE, base_preset=BASE_PRESET)
