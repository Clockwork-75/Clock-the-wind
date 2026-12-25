#!/bin/bash
# Clock the RSH is the same app served from /rsh/: this fills the folder from the root files (nothing here is edited by hand).
# Usage: tools/rsh/assemble.sh   (rsh/data stays as it is)
set -e
cd "$(dirname "$0")/../.."
for d in js css vendor img; do mkdir -p "rsh/$d"; cp -r "$d/." "rsh/$d/"; done   # overwrites, deletes nothing
mkdir -p rsh/icons
python3 - <<'P'
import re, json, base64
r = lambda p: open(p, encoding='utf-8').read()
def one(s, a, b, n=1):
    assert a in s, a
    return s.replace(a, b, n)
h = r('index.html')
h = one(h, '<html lang="hr">', '<html lang="hr" data-app="rsh">'); h = h.replace('Clock the Wind', 'Clock the RSH'); h = one(h, '<b>Clock</b>&nbsp;the Wind', '<b>Clock</b>&nbsp;the RSH')
h = one(h, '<link rel="stylesheet" href="css/app.css">', '<link rel="stylesheet" href="css/app.css">\n<link rel="stylesheet" href="css/rsh.css">')
h = one(h, '<button data-tab="course">Staza</button>', '<button data-tab="race">Utrka</button>\n    <button data-tab="acc">Točnost</button>\n    <button data-tab="course">Staza</button>')
h = one(h, '<div class="tabbody" id="tab-course">', '<div class="tabbody" id="tab-race"></div>\n  <div class="tabbody" id="tab-acc"></div>\n  <div class="tabbody" id="tab-course">')
h = one(h, '  <button id="fabCourse"', '  <button id="fabRace" class="fab"><svg viewBox="0 0 24 24"><path d="M12 3v14M12 4c4 3 6 7 6 11h-6M12 7c-3 2-4.500 5-5 8h5M4 18h16l-2 3H6z"/></svg>Utrka</button>\n  <button id="fabCourse"')
h = one(h, '  <button id="ovObs"', '  <button id="ovFleet" class="tgl ov on" title="Brodovi u utrci – stvarne pozicije sa službenog trackera"><svg viewBox="0 0 24 24"><path d="M12 3v13M12 4c4 3 6 6 6 10h-6M4 18h16l-2 3H6z"/></svg><span>+ Flota</span></button>\n  <button id="ovObs"')
h = h.replace('izmjereno na plutačama, svjetionicima i obalnim postajama (DHMZ)', 'izmjereno na svjetionicima i obalnim postajama (Bureau of Meteorology)')
h = one(h, '    <button data-tab="prestart">Prije starta</button>\n', ''); h = one(h, '  <div class="tabbody" id="tab-prestart"></div>\n', ''); h = one(h, '    <button data-tab="decision">Odluka</button>\n', ''); h = one(h, '  <div class="tabbody" id="tab-decision"></div>\n', ''); h = one(h, '    <button data-tab="debrief">Poslije</button>\n', ''); h = one(h, '  <div class="tabbody" id="tab-debrief"></div>\n', '')
h = one(h, '<button id="tglView" class="tgl"', '<button id="tglView" class="tgl" hidden')
h = one(h, '<button id="ovLight" class="tgl ov"', '<button id="ovLight" class="tgl ov" hidden')
open('rsh/index.html', 'w', encoding='utf-8').write(h)
s = r('sw.js'); s = one(s, "// Clock the Wind", "// Clock the RSH"); v = re.search(r"'ctw-shell-(v\d+)'", s).group(1)
s = s.replace("'ctw-shell-" + v + "'", "'rsh-shell-" + v + "'").replace("'ctw-tiles-v2'", "'rsh-tiles-v1'").replace("startsWith('ctw-shell')", "startsWith('rsh-shell')").replace("startsWith('ctw-tiles')", "startsWith('rsh-tiles')")
i = s.index('// relief pictures'); j = s.index("// The app's own files"); s = s[:i] + s[j:]; i = s.index("  if (url.includes('/data/relief/'))"); j = s.index('  // app shell: from the device'); s = s[:i] + s[j:]   # no relief here
s = one(s, " 'js/debrief.js', 'js/debrieftab.js', 'js/decision.js', 'js/decisiontab.js', 'js/filling.js', 'js/fillingtab.js',", ''); s = one(s, " 'data/names.json',", '')
s = one(s, "'js/gps.js',", "'js/gps.js', 'js/race.js', 'js/ais.js', 'js/racetab.js', 'js/accuracy.js', 'js/acctab.js', 'css/rsh.css', 'data/fleet.json', 'data/record.json',"); s = s.replace("'data/landmask.bin', ", "").replace(", 'data/polar_melges40.csv'", "")
s = one(s, "raw\\.githubusercontent\\.com", "raw\\.githubusercontent\\.com|feeds\\.cycaracing\\.com|ais\\.openwaters\\.io"); s = re.sub(r"\n  if \(new URL\(url\)\.pathname\.includes\('/rsh/'\).*", "", s)
open('rsh/sw.js', 'w', encoding='utf-8').write(s)
m = json.loads(r('manifest.webmanifest')); m.update(name='Clock the RSH', short_name='Clock the RSH', description='Rolex Sydney Hobart: prognoza, routing i utrka uživo', id='/Clock-the-wind/rsh/')
json.dump(m, open('rsh/manifest.webmanifest', 'w', encoding='utf-8'), ensure_ascii=False, indent=2)
P
cp tools/rsh/icons/* rsh/icons/
