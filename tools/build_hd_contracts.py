#!/usr/bin/env python3
"""HandDeck's mission -> blueprint table (handdeck/contracts.json) from the game's Game2.dcb and blueprints.json.

Every contract in the game data has its own id (the contractDefinitionId that Game.log and the game's telemetry
report for the contract you track) and names the blueprint pools it rewards from. HandDeck shows the blueprints of
those pools for the mission you are doing.
Usage: python3 build_hd_contracts.py Game2.dcb blueprints.json version -o ../handdeck/contracts.json"""
import argparse, json, os, re, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from dcb import DCB

G = re.compile(r'[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}')


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('dcb'); ap.add_argument('blueprints'); ap.add_argument('version'); ap.add_argument('-o', required=True)
    a = ap.parse_args()
    d = DCB(a.dcb)
    R = d.records()
    pools = {r['guid'] for r in R if d.sname(r['si']) == 'BlueprintPoolRecord'}
    items = {}
    for b in json.load(open(a.blueprints, encoding='utf-8')):
        n = ((b.get('Output') or {}).get('Name') or '').strip()
        for p in (b.get('Availability') or {}).get('RewardPools') or []:
            if n:
                items.setdefault(p['UUID'], set()).add(n)
    contracts = {}

    def walk(o):
        if isinstance(o, dict):
            if isinstance(o.get('id'), str) and G.fullmatch(o['id']) and 'debugName' in o:
                found = {x for x in G.findall(json.dumps(o, default=str)) if x in pools}
                names = set().union(*[items.get(p, set()) for p in found]) if found else set()
                if names:
                    contracts[o['id']] = (o.get('debugName') or '', sorted(names))
            for v in o.values():
                walk(v)
        elif isinstance(o, list):
            for v in o:
                walk(v)

    for r in R:
        if d.sname(r['si']) == 'ContractGenerator':
            walk(d.inst(r['si'], r['ii'], 0, True))
    names = sorted({n for _d, ns in contracts.values() for n in ns})
    idx = {n: i for i, n in enumerate(names)}
    out = {'v': a.version, 'names': names, 'c': {k: [dn, [idx[n] for n in ns]] for k, (dn, ns) in sorted(contracts.items())}}
    with open(a.o, 'w', encoding='utf-8') as f:
        json.dump(out, f, separators=(',', ':'), ensure_ascii=False)
    print('%d contracts with blueprint rewards, %d blueprints -> %s' % (len(contracts), len(names), a.o))


if __name__ == '__main__':
    main()
