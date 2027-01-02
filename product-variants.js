(function(root,factory){
  const api=factory();
  if(typeof module!=="undefined"&&module.exports)module.exports=api;
  if(root)root.HypebrandVariantModel=api;
})(typeof globalThis!=="undefined"?globalThis:this,function(){
  "use strict";
  const key=value=>String(value??"").trim().toLocaleLowerCase("en");
  const clean=value=>String(value??"").trim();
  const urls=value=>clean(value).split(",").map(item=>item.trim()).filter(Boolean).join(", ");
  const same=(a,b)=>JSON.stringify(a??null)===JSON.stringify(b??null);

  function deriveVariantAttributes(rows){
    const colors=new Map(),sizes=new Map(),conflicts=[],comboKeys=new Set();
    const addConflict=(type,label,ids)=>{
      let conflict=conflicts.find(item=>item.type===type&&item.label===label);
      if(!conflict){conflict={type,label,ids:[]};conflicts.push(conflict);}
      conflict.ids=[...new Set([...conflict.ids,...ids.filter(Boolean).map(String)])];
    };
    for(const row of rows||[]){
      const color=clean(row.color),size=clean(row.size),colorKey=key(color),sizeKey=key(size);
      if(colorKey){
        const value={color,image_link:clean(row.image_link)||null,additional_image_link:urls(row.additional_image_link)||null};
        const current=colors.get(colorKey);
        if(!current)colors.set(colorKey,{...value,sourceIds:row.id?[String(row.id)]:[]});
        else{
          if(!same(current.image_link,value.image_link)||!same(current.additional_image_link,value.additional_image_link))
            addConflict("color-image",current.color,[...current.sourceIds,row.id].filter(Boolean));
          if(row.id)current.sourceIds.push(String(row.id));
        }
      }
      if(sizeKey){
        const value={size,price:row.price===""||row.price===undefined?null:row.price,sale_price:row.sale_price===""||row.sale_price===undefined?null:row.sale_price};
        const current=sizes.get(sizeKey);
        if(!current)sizes.set(sizeKey,{...value,sourceIds:row.id?[String(row.id)]:[]});
        else{
          if(!same(current.price,value.price)||!same(current.sale_price,value.sale_price))
            addConflict("size-price",current.size,[...current.sourceIds,row.id].filter(Boolean));
          if(row.id)current.sourceIds.push(String(row.id));
        }
      }
      if(colorKey&&sizeKey){
        const combo=colorKey+"::"+sizeKey;
        if(comboKeys.has(combo))addConflict("duplicate-combination",color+" / "+size,[row.id].filter(Boolean));
        comboKeys.add(combo);
      }
    }
    return {colors:[...colors.values()],sizes:[...sizes.values()],conflicts};
  }

  function validateVariantDraft(colors,sizes){
    if(!colors?.length)return {error:"Tambahkan minimal satu Color."};
    if(!sizes?.length)return {error:"Tambahkan minimal satu Size."};
    const colorKeys=colors.map(item=>key(item.color));
    if(colorKeys.some(value=>!value))return {error:"Nama Color wajib diisi."};
    if(new Set(colorKeys).size!==colorKeys.length)return {error:"Nama Color tidak boleh duplikat."};
    const sizeKeys=sizes.map(item=>key(item.size));
    if(sizeKeys.some(value=>!value))return {error:"Nama Size wajib diisi."};
    if(new Set(sizeKeys).size!==sizeKeys.length)return {error:"Nama Size tidak boleh duplikat."};
    for(const item of sizes){
      for(const field of ["price","sale_price"]){
        const raw=item[field];
        if(raw!==null&&raw!==undefined&&raw!==""&&(!Number.isFinite(Number(raw))||Number(raw)<0))
          return {error:"Harga Size harus berupa angka valid dan tidak negatif."};
      }
    }
    return {error:null};
  }

  function buildVariantMatrix({colors,sizes,existingRows,idFactory}){
    const rows=existingRows||[],used=new Set(),records=[],combined=new Map(),colorOnly=new Map(),sizeOnly=new Map();
    for(const row of rows){
      const c=key(row.color),s=key(row.size),id=String(row.id??"");
      if(!id)continue;
      if(c&&s){const k=c+"::"+s;if(!combined.has(k))combined.set(k,[]);combined.get(k).push(row);}
      else if(c&&!s){if(!colorOnly.has(c))colorOnly.set(c,[]);colorOnly.get(c).push(row);}
      else if(!c&&s){if(!sizeOnly.has(s))sizeOnly.set(s,[]);sizeOnly.get(s).push(row);}
    }
    for(const color of colors){
      for(const size of sizes){
        const c=key(color.color),s=key(size.size),comboKey=c+"::"+s;
        const provenance=(rows||[]).find(row=>row.id&&!used.has(String(row.id))&&(color.sourceIds||[]).includes(String(row.id))&&(size.sourceIds||[]).includes(String(row.id)));
        const match=provenance||(combined.get(comboKey)||[]).find(row=>!used.has(String(row.id)));
        let source=match;
        if(!source)source=(colorOnly.get(c)||[]).find(row=>!used.has(String(row.id)));
        if(!source)source=(sizeOnly.get(s)||[]).find(row=>!used.has(String(row.id)));
        const id=source?String(source.id):idFactory();
        if(source)used.add(String(source.id));
        records.push({
          id,color:clean(color.color),size:clean(size.size),
          image_link:clean(color.image_link)||null,
          additional_image_link:urls(color.additional_image_link)||null,
          price:size.price===""||size.price===undefined?null:size.price,
          sale_price:size.sale_price===""||size.sale_price===undefined?null:size.sale_price
        });
      }
    }
    const unassignedRows=rows.filter(row=>row.id&&!used.has(String(row.id)));
    return {records,deleteIds:unassignedRows.map(row=>String(row.id)),unassignedRows};
  }

  return {deriveVariantAttributes,buildVariantMatrix,validateVariantDraft,normalizeKey:key};
});
