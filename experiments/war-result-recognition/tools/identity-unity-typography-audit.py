#!/usr/bin/env python3
"""Inventory private Unity TMP objects and candidate serialized references.

Pointer targets are resolved by UnityPy. Without a matching TMP type tree,
offsets do not establish which field owns a pointer or a fallback ordering.
"""
import argparse, collections, hashlib, io, json, struct, unicodedata
from pathlib import Path
import UnityPy
from UnityPy.classes.PPtr import PPtr
from fontTools.ttLib import TTFont, TTLibError
from PIL import Image, ImageDraw, ImageFont

def audit(source):
    env=UnityPy.load(str(source)); objects=list(env.objects); cache={}
    target_ids={o.path_id for o in objects if o.type.name in ("Font","Texture2D","Material","MonoBehaviour","MonoScript")}
    def target(obj, fid, pid):
        key=(id(obj.assets_file),fid,pid)
        if key not in cache:
            try: cache[key]=PPtr(m_FileID=fid,m_PathID=pid,assetsfile=obj.assets_file).deref() if pid else None
            except Exception: cache[key]=None
        return cache[key]
    def script(obj):
        raw=obj.get_raw_data()
        if len(raw)<28:return None
        fid,pid=struct.unpack_from("<iq",raw,16); ptr=target(obj,fid,pid)
        if not ptr or ptr.type.name!="MonoScript":return None
        return ptr.read().m_ClassName
    names={"TMP_FontAsset","TMP_Settings","TextMeshProUGUI","TextMeshPro","TMP_Text"}
    tmp=[]; fonts=[]; counts=collections.Counter()
    for obj in objects:
        if obj.type.name=="Font":
            font=obj.read();fonts.append((obj,font))
        if obj.type.name!="MonoBehaviour":continue
        cls=script(obj)
        if cls in names:tmp.append((obj,cls));counts[cls]+=1
    rows=[]
    for obj,cls in tmp:
        raw=obj.get_raw_data(); refs=[]
        # Candidate PPtrs are 4-byte aligned in Unity serialized objects.
        for offset in range(28,len(raw)-11,4):
            fid,pid=struct.unpack_from("<iq",raw,offset)
            if fid<0 or fid>len(obj.assets_file.externals) or pid not in target_ids:continue
            ptr=target(obj,fid,pid)
            if not ptr:continue
            typ=ptr.type.name
            if typ in ("Font","Texture2D","Material"):
                refs.append(dict(offset=offset,type=typ,file=ptr.assets_file.name,pathId=ptr.path_id))
            elif typ=="MonoBehaviour":
                # Only classify known TMP assets; avoid inferring field semantics.
                data=ptr.get_raw_data()
                if len(data)>=28:
                    sf,sp=struct.unpack_from("<iq",data,16); script_ptr=target(ptr,sf,sp)
                    if script_ptr and script_ptr.type.name=="MonoScript" and script_ptr.read().m_ClassName=="TMP_FontAsset":
                        refs.append(dict(offset=offset,type="TMP_FontAsset",file=ptr.assets_file.name,pathId=ptr.path_id))
        lists=[]
        for ref in refs:
            offset=ref["offset"]
            if ref["type"]!="TMP_FontAsset" or offset<4:continue
            count=struct.unpack_from("<i",raw,offset-4)[0]
            if not 2<=count<=64 or offset+12*count>len(raw):continue
            group=[r for r in refs if r["type"]=="TMP_FontAsset" and
                   offset<=r["offset"]<offset+12*count and (r["offset"]-offset)%12==0]
            if len(group)==count:lists.append(dict(offset=offset,count=count,targets=group))
        rows.append(dict(file=obj.assets_file.name,pathId=obj.path_id,script=cls,bytes=len(raw),
                         resolvedPointerCandidates=refs,serializedFontAssetLists=lists))
    font_rows=[]
    for obj,font in fonts:
        raw=bytes(font.m_FontData or b"")
        try:
            with TTFont(io.BytesIO(raw)) as tt:
                cmap=tt.getBestCmap() or {}
                font_rows.append(dict(name=font.m_Name,pathId=obj.path_id,sha256=hashlib.sha256(raw).hexdigest(),
                                      scalarCount=sum(v!=".notdef" for v in cmap.values())))
        except TTLibError:font_rows.append(dict(name=font.m_Name,pathId=obj.path_id,status="unreadable"))
    return dict(schemaVersion=1,sourceSha256=hashlib.file_digest(source.open("rb"),"sha256").hexdigest(),
                scripts=dict(counts),fonts=font_rows,objects=rows,
                limitations=["Pointer resolution confirms targets only. Field names, fallback order, runtime selection and dynamic atlas behavior require matching TMP type trees or runtime evidence."])

def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument("--unity-data",type=Path,required=True)
    p.add_argument("--output",type=Path,required=True);a=p.parse_args()
    result=audit(a.unity_data)
    with a.output.open("x",encoding="utf-8") as f:json.dump(result,f,ensure_ascii=False,indent=2);f.write("\n")
    print(json.dumps({"scripts":result["scripts"],"fonts":len(result["fonts"]),"objects":len(result["objects"])}))
if __name__=="__main__":main()
