"""Solaris Grid AI - operator savings vs cost (answer to Reviewer 2).

Savings come from ONE quantified mechanism: fewer battery cycles, using the cycle
reduction measured in 02_compare.py (normal day). Everything labelled ASSUMPTION is a
placeholder to replace with operator quotes. Upsides not counted are listed in the output.

Run: python 03_savings.py  ->  results/savings.csv
"""
from pathlib import Path
import pandas as pd

RESULTS_DIR = Path(__file__).resolve().parent / "results"

# ---- costs (from project documentation, Sec 6.2) ----
GATEWAY_KES = 25_000          # one-off price per site
SUBSCRIPTION_KES_MONTH = 6_000
AMORT_YEARS = 3               # ASSUMPTION: spread gateway over 3 years
annual_cost = SUBSCRIPTION_KES_MONTH * 12 + GATEWAY_KES / AMORT_YEARS

# ---- measured in simulation (02_compare.py, normal day) ----
CYC_UNMANAGED, CYC_SOLARIS = 0.59, 0.43
cycle_cut = 1 - CYC_SOLARIS / CYC_UNMANAGED          # fraction of battery cycling avoided

# ---- ASSUMPTIONS ----
BATT_KES_PER_KWH = 30_000     # installed LiFePO4, ASSUMPTION
CYCLE_LIFE = 3_500            # equivalent full cycles, ASSUMPTION
BATT_KWH_PER_DAILY_KWH = 0.8  # simulation ratio: 8 kWh battery for ~10 kWh/day load


def annual_saving(daily_kwh):
    batt_kwh = daily_kwh * BATT_KWH_PER_DAILY_KWH
    wear_per_cycle = batt_kwh * BATT_KES_PER_KWH / CYCLE_LIFE
    return wear_per_cycle * CYC_UNMANAGED * 365 * cycle_cut


def main():
    rows = []
    for name, kwh in (("Simulation scale (10 kWh/day)", 10), ("Doc example site (135 kWh/day)", 135), ("Large site (400 kWh/day)", 400)):
        s = annual_saving(kwh)
        rows.append({"site": name, "battery_wear_saving_KES_yr": round(s), "solaris_cost_KES_yr": round(annual_cost),
                     "net_KES_yr": round(s - annual_cost), "pays_for_itself": s >= annual_cost,
                     "max_monthly_fee_if_operator_keeps_half_KES": round(s / 2 / 12)})
    df = pd.DataFrame(rows)
    RESULTS_DIR.mkdir(parents=True, exist_ok=True)
    df.to_csv(RESULTS_DIR / "savings.csv", index=False)
    print(f"Battery cycling avoided (sim): {cycle_cut:.0%}   Annual Solaris cost: KES {annual_cost:,.0f}\n")
    print(df.to_string(index=False))
    print(f"\nBreak-even site size on battery wear alone: ~{annual_cost / annual_saving(1):,.0f} kWh/day")
    print("NOT counted (upside to measure in a pilot): battery capex deferral from smaller sizing, avoided outages,"
          " EV-charging revenue enabled, recovered curtailed solar.")


if __name__ == "__main__":
    main()
