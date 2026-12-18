"""Run the simulation and rebuild all tables and figures in a separate folder."""
from pathlib import Path
import argparse
import subprocess
import sys

ROOT = Path(__file__).resolve().parent
cli = argparse.ArgumentParser(description=__doc__)
cli.add_argument('--quick', action='store_true')
args = cli.parse_args()
dest = ROOT / 'outputs' / ('quick' if args.quick else 'full')
dest.mkdir(parents=True, exist_ok=True)
for script in ('simulation', 'make_tables', 'make_figures'):
    command = [sys.executable, str(ROOT / (script+'.py'))]
    if script == 'simulation' and args.quick:
        command.append('--quick')
    subprocess.run(command, cwd=dest, check=True)
print(dest)
