# Sydney Harbour water from OpenStreetMap (Overpass mirrors), printed as gzip+base64
import json,urllib.request,urllib.parse,gzip,base64,time,concurrent.futures as cf
q='[out:json][timeout:50];(relation["natural"~"^(water|bay|coastline)$"](-33.880,151.17,-33.795,151.30);way["natural"~"^(water|coastline|bay)$"](-33.880,151.17,-33.795,151.30););out geom(-33.90,151.0,-33.77,151.32);'
H=['https://overpass-api.de/api/interpreter','https://lz4.overpass-api.de/api/interpreter','https://z.overpass-api.de/api/interpreter','https://overpass.private.coffee/api/interpreter','https://maps.mail.ru/osm/tools/overpass/api/interpreter','https://overpass.kumi.systems/api/interpreter','https://overpass.osm.jp/api/interpreter']
def f(h):
    try:
        r=urllib.request.Request(h,data=urllib.parse.urlencode({'data':q}).encode(),headers={'User-Agent':'ClockTheRSH/1.0 (non-commercial)'})
        return h,json.load(urllib.request.urlopen(r,timeout=70)),None
    except Exception as e: return h,None,repr(e)[:160]
done=False
with cf.ThreadPoolExecutor(7) as ex:
    for x in cf.as_completed([ex.submit(f,h) for h in H]):
        h,j,e=x.result(); print(h,e or len(j['elements']),flush=True)
        if j and j['elements'] and not done:
            done=True
            for el in j['elements']: print('EL',el['type'],el['id'],el.get('tags',{}).get('name'),el.get('tags',{}).get('natural'),el.get('tags',{}).get('water'))
            o=[{'t':el['type'],'id':el['id'],'n':el.get('tags',{}).get('name'),'k':el.get('tags',{}).get('natural'),'w':[[m.get('role',''),[[round(p['lon'],5),round(p['lat'],5)] if p else None for p in m['geometry']]] for m in (el.get('members') or [{'role':'','geometry':el.get('geometry')}]) if m.get('geometry')]} for el in j['elements']]
            b=base64.b64encode(gzip.compress(json.dumps(o,separators=(',',':')).encode(),9)).decode()
            print('LEN',len(b)); [print('B64 '+b[i:i+4000]) for i in range(0,len(b),4000)]
