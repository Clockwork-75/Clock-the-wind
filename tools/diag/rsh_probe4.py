import urllib.request, subprocess, sys, site
subprocess.run([sys.executable, '-m', 'pip', 'install', '-q', '--break-system-packages', 'pypdf'], capture_output=True); sys.path.append(site.getusersitepackages())
from pypdf import PdfReader; import io
B = 'https://images.cycaracing.com/media/'
for f in ('3459858/rshyr26-startlines-241226.pdf', '3459878/rshyr-26-provision-division-list-final-241226.pdf', '3459771/2026-rshyr-sailing-instructions.pdf'):
    b = urllib.request.urlopen(urllib.request.Request(B + f, headers={'User-Agent': 'ClockTheRSH-probe/1.0'}), timeout=40).read(); r = PdfReader(io.BytesIO(b)); print('=====', f, len(b), 'str', len(r.pages))
    for p in r.pages: print(p.extract_text())
