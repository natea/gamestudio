import os, shutil, pathlib
bad=set()
for root in (pathlib.Path.home()/".triton", pathlib.Path.home()/"wangp"):
    if not root.exists(): continue
    for d,_,fs in os.walk(root):
        if "triton" not in d: continue
        for f in fs:
            p=os.path.join(d,f)
            try: b=open(p,"rb").read()
            except OSError: continue
            if not f.endswith((".lock",".py",".pyi")) and not b.strip(b"\0") and ("cache" in d) and "site-packages" not in d: bad.add(d)
for d in sorted(bad): print("remove", d); shutil.rmtree(d)
print(len(bad),"damaged cache entries")
