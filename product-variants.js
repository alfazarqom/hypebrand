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
    const colors=new Map(),sizes=new Map(),comboRows=new Map();
    for(const row of rows||[]){
      const color=clean(row.color),size=clean(row.size),colorKey=key(color),sizeKey=key(size),id=String(row.id??"");
      if(colorKey){
        const value={image_link:clean(row.image_link)||null,additional_image_link:urls(row.additional_image_link)||null};
        let current=colors.get(colorKey);
        if(!current){current={color,image_link:value.image_link,additional_image_link:value.additional_image_link,sourceIds:[],imageOptions:[]};colors.set(colorKey,current);}
        if(id)current.sourceIds.push(id);
        const option=current.imageOptions.find(item=>same(item.value,value));
        if(option){if(id)option.sourceIds.push(id);}else current.imageOptions.push({value,sourceIds:id?[id]:[]});
      }
      if(sizeKey){
        const value={price:row.price===""||row.price===undefined?null:row.price,sale_price:row.sale_price===""||row.sale_price===undefined?null:row.sale_price};
        let current=sizes.get(sizeKey);
        if(!current){current={size,price:value.price,sale_price:value.sale_price,sourceIds:[],priceOptions:[]};sizes.set(sizeKey,current);}
        if(id)current.sourceIds.push(id);
        const option=current.priceOptions.find(item=>same(item.value,value));
        if(option){if(id)option.sourceIds.push(id);}else current.priceOptions.push({value,sourceIds:id?[id]:[]});
      }
      if(colorKey&&sizeKey){
        const comboKey=colorKey+"::"+sizeKey;
        if(!comboRows.has(comboKey))comboRows.set(comboKey,{label:color+" / "+size,rows:[]});
        comboRows.get(comboKey).rows.push(row);
      }
    }
    const conflicts=[];
    for(const item of colors.values())if(item.imageOptions.length>1)conflicts.push({type:"color-image",label:item.color,options:item.imageOptions.map(option=>({value:option.value,sourceIds:option.sourceIds,label:[option.value.image_link||"Tanpa Image Link",option.value.additional_image_link||"Tanpa Additional Image"].join(" · ")}))});
    for(const item of sizes.values())if(item.priceOptions.length>1)conflicts.push({type:"size-price",label:item.size,options:item.priceOptions.map(option=>({value:option.value,sourceIds:option.sourceIds,label:"Price: "+(option.value.price??"—")+" · Sale: "+(option.value.sale_price??"—")}))});
    for(const [comboKey,item] of comboRows)if(item.rows.length>1)conflicts.push({type:"duplicate-combination",label:item.label,comboKey,options:item.rows.map(row=>({value:String(row.id),sourceIds:[String(row.id)],label:"Pertahankan record "+String(row.id)}))});
    return {colors:[...colors.values()].map(({imageOptions,...item})=>item),sizes:[...sizes.values()].map(({priceOptions,...item})=>item),conflicts};
  }
  function validateVariantDraft(colors,sizes){
    const colorList=colors||[],sizeList=sizes||[],colorKeys=colorList.map(item=>key(item.color));
    if(colorKeys.some(value=>!value))return {error:"Nama Color wajib diisi."};
    if(new Set(colorKeys).size!==colorKeys.length)return {error:"Nama Color tidak boleh duplikat."};
    const sizeKeys=sizeList.map(item=>key(item.size));
    if(sizeKeys.some(value=>!value))return {error:"Nama Size wajib diisi."};
    if(new Set(sizeKeys).size!==sizeKeys.length)return {error:"Nama Size tidak boleh duplikat."};
    for(const item of sizeList)for(const field of ["price","sale_price"]){const raw=item[field];if(raw!==null&&raw!==undefined&&raw!==""&&(!Number.isFinite(Number(raw))||Number(raw)<0))return {error:"Harga Size harus berupa angka valid dan tidak negatif."};}
    return {error:null};
  }
  function buildVariantMatrix({colors,sizes,existingRows,idFactory,preferredIds}){
    const colorList=colors||[],sizeList=sizes||[],rows=existingRows||[],used=new Set(),records=[],combinations=[];
    if(!colorList.length&&!sizeList.length)combinations.push({color:null,size:null});
    else if(!colorList.length)for(const size of sizeList)combinations.push({color:null,size});
    else if(!sizeList.length)for(const color of colorList)combinations.push({color,size:null});
    else for(const color of colorList)for(const size of sizeList)combinations.push({color,size});
    for(const combo of combinations){
      const c=key(combo.color?.color),s=key(combo.size?.size),comboKey=c+"::"+s,available=rows.filter(row=>row.id&&!used.has(String(row.id)));
      let match=null;const preferred=preferredIds?.[comboKey];
      if(preferred)match=available.find(row=>String(row.id)===String(preferred))||null;
      if(!match&&c&&s)match=available.find(row=>key(row.color)===c&&key(row.size)===s)||null;
      if(!match&&combo.color?.sourceIds?.length)match=available.find(row=>combo.color.sourceIds.includes(String(row.id)))||null;
      if(!match&&combo.size?.sourceIds?.length)match=available.find(row=>combo.size.sourceIds.includes(String(row.id)))||null;
      if(!match&&c)match=available.find(row=>key(row.color)===c)||null;
      if(!match&&s)match=available.find(row=>key(row.size)===s)||null;
      if(!match&&!c&&!s)match=available[0]||null;
      if(match)used.add(String(match.id));
      records.push({id:match?String(match.id):idFactory(),color:combo.color?clean(combo.color.color):null,size:combo.size?clean(combo.size.size):null,image_link:combo.color?clean(combo.color.image_link)||null:null,additional_image_link:combo.color?urls(combo.color.additional_image_link)||null:null,price:combo.size?(combo.size.price===""||combo.size.price===undefined?null:combo.size.price):null,sale_price:combo.size?(combo.size.sale_price===""||combo.size.sale_price===undefined?null:combo.size.sale_price):null});
    }
    const unassignedRows=rows.filter(row=>row.id&&!used.has(String(row.id)));
    return {records,deleteIds:unassignedRows.map(row=>String(row.id)),unassignedRows};
  }
  return {deriveVariantAttributes,buildVariantMatrix,validateVariantDraft,normalizeKey:key};
});