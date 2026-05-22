
function isProductSearchMatch(p,q){
 q=String(q||"").toLowerCase().trim();
 if(!q)return true;
 return (p.name||"").toLowerCase().includes(q) || (p.sku||"").toLowerCase().includes(q) || String(p.barcode||"").toLowerCase().includes(q);
}

function addNewSupplier(){
 let v=(document.getElementById("newSupInput")?.value||"").trim();
 if(!v)return alert("Enter supplier name");
 if(suppliers.some(s=>s.toLowerCase()==v.toLowerCase()))return alert("Supplier already exists");
 suppliers.push(v);
 if(document.getElementById("ps")){
   ps.innerHTML=suppliers.map(s=>`<option>${s}</option>`).join("");
   ps.value=v;
 }
 if(document.getElementById("supFilter")){
   supFilter.innerHTML='<option value="">All Suppliers</option>'+suppliers.map(s=>`<option>${s}</option>`).join("");
 }
 if(document.getElementById("newSupInput"))newSupInput.value="";
 toast("Supplier added");
}


let products=[],customers=[],suppliers=[],coupons=[],categories=[],settings={},cart=[],currentCustomer=null,discount=0,charts={},cameraScanner=null,cameraBusy=false,currentBarcodeProduct=null,lastInvoice=null,lastAutoAddValue="";

const money=n=>"₹"+Number(n||0).toFixed(2);
const moneyText=n=>"Rs."+Number(n||0).toFixed(2);
const getInvoices=()=>JSON.parse(localStorage.getItem("sm_invoices_clean")||"[]");
const setInvoices=a=>localStorage.setItem("sm_invoices_clean",JSON.stringify(a));

function getBillNumber(no){
 const m=String(no||"").match(/(\d+)$/);
 return m?parseInt(m[1],10):0;
}
function nextBillNo(){
 const inv=getInvoices();
 const max=inv.length?Math.max(...inv.map(i=>getBillNumber(i.no))):0;
 return "INV"+String(max+1).padStart(4,"0");
}
function normalizeInvoiceNo(no){
 const n=getBillNumber(no);
 return n?"INV"+String(n).padStart(4,"0"):String(no||"");
}

function defaultGstByCategory(cat){
 const c=String(cat||"").toLowerCase();
 if(c.includes("beverage")||c.includes("drink"))return 18;
 if(c.includes("snack"))return 12;
 if(c.includes("dairy")||c.includes("milk")||c.includes("grocery"))return 5;
 return 5;
}

function autoFillGST(){
 const el=document.getElementById("pg");
 if(el) el.value=defaultGstByCategory(document.getElementById("pc")?.value||"");
}
function clearProductValidation(){
 [pn,pu,pc,ps,pp,pst,pl,pmfg,pexp].forEach(el=>{if(el) el.classList.remove("border-red-500","ring-2","ring-red-200")});
 const old=document.getElementById("productValidationBox");
 if(old) old.remove();
}
function markProductError(el){
 if(el){el.classList.add("border-red-500","ring-2","ring-red-200"); el.focus();}
}
function showProductError(message,el){
 clearProductValidation();
 markProductError(el);
 const box=document.createElement("div");
 box.id="productValidationBox";
 box.className="mt-3 p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 font-bold text-sm";
 box.innerText=message;
 const form=document.querySelector("#productModal form");
 const grid=form?.querySelector(".grid");
 if(grid) grid.after(box); else form?.prepend(box);
 alert(message);
 return false;
}
function dateOnly(v){
 if(!v) return null;
 const m=String(v).match(/^(\d{4})-(\d{2})-(\d{2})$/);
 if(!m) return null;
 const d=new Date(Number(m[1]), Number(m[2])-1, Number(m[3]));
 d.setHours(0,0,0,0);
 return isNaN(d.getTime()) ? null : d;
}
function todayOnly(){
 const t=new Date();
 t.setHours(0,0,0,0);
 return t;
}
function setFieldError(el,message){
 if(!el) return;
 el.classList.add("border-red-500","ring-2","ring-red-200");
 el.focus();
 el.setCustomValidity(message || "Invalid value");
 el.reportValidity();
 setTimeout(()=>el.setCustomValidity(""),2500);
}
function validateProductForm(){
 clearProductValidation();
 const name=(pn?.value||"").trim();
 const unit=(pu?.value||"").trim();
 const category=(pc?.value||"").trim();
 const supplier=(ps?.value||"").trim();
 const price=Number(pp?.value);
 const stock=Number(pst?.value);
 const low=Number(pl?.value);
 const mfgValue=(pmfg?.value||"").trim();
 const expValue=(pexp?.value||"").trim();
 const today=todayOnly();
 const mfgDate=dateOnly(mfgValue);
 const expDate=dateOnly(expValue);

 if(!name) return showProductError("Product name is required", pn);
 if(!unit) return showProductError("Please select unit", pu);
 if(!category) return showProductError("Please select category", pc);
 if(!supplier) return showProductError("Please select supplier", ps);
 if(!Number.isFinite(price) || price<=0) return showProductError("Price must be greater than 0", pp);
 if(!Number.isFinite(stock) || stock<0) return showProductError("Stock cannot be negative", pst);
 if(!Number.isFinite(low) || low<1) return showProductError("Low stock limit must be 1 or above", pl);
 if(!mfgValue) return showProductError("Manufacturing date is required", pmfg);
 if(!mfgDate) return showProductError("Manufacturing date is invalid", pmfg);
 // Manufacturing date should be an old date only. Today/future is not allowed.
 if(mfgDate>=today) return showProductError("Manufacturing date cannot be today or future date", pmfg);
 if(!expValue) return showProductError("Expiry date is required", pexp);
 if(!expDate) return showProductError("Expiry date is invalid", pexp);
 if(expDate<=mfgDate) return showProductError("Expiry date must be after manufacturing date", pexp);
 if(expDate<=today) return showProductError("Expiry date must be a future date", pexp);
 const editing=editId?.value||"";
 const duplicate=products.find(p=>p.id!==editing && String(p.name||"").trim().toLowerCase()===name.toLowerCase() && String(p.unit||"").trim().toLowerCase()===unit.toLowerCase());
 if(duplicate) return showProductError("Same product and unit already exists", pn);
 clearProductValidation();
 return true;
}
function normalizeProductsGST(){
 products=products.map(p=>({...p,gst:(p.gst===undefined||p.gst===null||p.gst==="")?defaultGstByCategory(p.category):Number(p.gst)}));
 localStorage.setItem("sm_products_clean",JSON.stringify(products));
}

function fixDefaultInvoices(defaultInvoices){
 // Update old BILL numbers to INV numbers and remove old demo invoice 6.
 const oldKey="sm_inv_number_update_delete_6_done";
 let arr=getInvoices();
 if(!arr.length) arr=defaultInvoices||[];
 arr=arr
   .filter(i=>getBillNumber(i.no)!==6)
   .map(i=>({...i,no:normalizeInvoiceNo(i.no)}));
 const hasOldBill=arr.some(i=>String(i.no||"").startsWith("BILL"));
 if(localStorage.getItem(oldKey)!=="yes" || hasOldBill){
   setInvoices(arr);
   localStorage.setItem(oldKey,"yes");
 }
}
const saveProducts=()=>localStorage.setItem("sm_products_clean",JSON.stringify(products));
const saveCustomers=()=>localStorage.setItem("sm_customers_clean",JSON.stringify(customers));
const saveSettingsLocal=()=>localStorage.setItem("sm_settings_clean",JSON.stringify(settings));

function getCurrentShopSettings(inv){
 let saved={};
 try{ saved=JSON.parse(localStorage.getItem("sm_settings_clean")||"{}"); }catch(e){ saved={}; }
 const oldShop=(inv&&inv.shop)?inv.shop:{};
 return {
   shopName: saved.shopName || settings.shopName || oldShop.shopName || "SuperMart Fresh",
   phone: saved.phone || settings.phone || oldShop.phone || "",
   address: saved.address || settings.address || oldShop.address || "Tamil Nadu",
   gstin: saved.gstin || settings.gstin || oldShop.gstin || ""
 };
}

function saveSettings(){
 settings={
   shopName:(document.getElementById("shopName")?.value||"").trim(),
   phone:(document.getElementById("shopPhone")?.value||"").trim(),
   address:(document.getElementById("shopAddress")?.value||"").trim(),
   gstin:(document.getElementById("shopGstin")?.value||"").trim()
 };
 saveSettingsLocal();
 if(typeof toast==="function") toast("Settings saved. Bill updated.");
 if(typeof lastInvoice==="object" && lastInvoice){ printInvoice(lastInvoice); }
 renderAll();
}
window.saveSettings=saveSettings;
function toast(m){toastEl=document.getElementById("toast");toastEl.innerText=m;toastEl.classList.remove("hidden");setTimeout(()=>toastEl.classList.add("hidden"),2200)}
function closeSuccess(){successModal.classList.remove("show")}

async function init(){
 let d=await fetch("assets/js/data.json").then(r=>r.json()).catch(()=>null);
 if(!d){alert("Use Live Server. data.json not loaded.");return}
 let savedProducts=null;
 try{ savedProducts=JSON.parse(localStorage.getItem("sm_products_clean")||"null"); }catch(e){ savedProducts=null; }
 // Keep default 25 products on fresh/old systems. If old saved data has only 5 demo products, restore 25 defaults.
 if(!Array.isArray(savedProducts) || savedProducts.length<25){
   products=d.products||[];
   localStorage.setItem("sm_products_clean",JSON.stringify(products));
 }else{
   products=savedProducts;
 }
 normalizeProductsGST();
 customers=JSON.parse(localStorage.getItem("sm_customers_clean")||JSON.stringify(d.customers));
 settings=JSON.parse(localStorage.getItem("sm_settings_clean")||JSON.stringify(d.settings));
 suppliers=d.suppliers; coupons=d.coupons;
 categories=JSON.parse(localStorage.getItem("sm_categories_clean")||JSON.stringify(d.categories));
 if(!localStorage.getItem("sm_invoices_clean"))setInvoices(d.invoices||[]);
 fixDefaultInvoices(d.invoices||[]);
 setupUI(); bindNavigation(); renderAll(); if(window.lucide)lucide.createIcons();
}
function setupUI(){
 today.innerText=new Date().toLocaleDateString();
 menuBtn.onclick=()=>{sidebar.classList.remove("-translate-x-full");overlay.classList.remove("hidden")}
 closeSide.onclick=overlay.onclick=()=>{sidebar.classList.add("-translate-x-full");overlay.classList.add("hidden")}
 cashReceived.oninput=renderCart;
 let cats=categories.length?categories:[...new Set(products.map(p=>p.category))];
 catFilter.innerHTML='<option value="">All Category</option>'+cats.map(c=>`<option>${c}</option>`).join("");
 pc.innerHTML=cats.map(c=>`<option>${c}</option>`).join("");
 pc.onchange=autoFillGST;
 if(document.getElementById("scanCategoryFilter")) scanCategoryFilter.innerHTML='<option value="">All Category</option>'+cats.map(c=>`<option>${c}</option>`).join("");
 supFilter.innerHTML='<option value="">All Suppliers</option>'+suppliers.map(s=>`<option>${s}</option>`).join("");
 ps.innerHTML=suppliers.map(s=>`<option>${s}</option>`).join("");
 shopName.value=settings.shopName||""; shopPhone.value=settings.phone||""; shopAddress.value=settings.address||""; shopGstin.value=settings.gstin||"";
}
function bindNavigation(){
 document.querySelectorAll("[data-page]").forEach(btn=>{
   btn.onclick=()=>showPage(btn.dataset.page,btn);
 });
}
function showPage(id,btn){
 document.querySelectorAll(".page").forEach(p=>p.classList.add("hidden"));
 document.getElementById(id)?.classList.remove("hidden");
 document.querySelectorAll("[data-page]").forEach(n=>n.classList.remove("active"));
 btn?.classList.add("active");
 pageTitle.innerText=btn?btn.innerText.trim():id;
 sidebar.classList.add("-translate-x-full"); overlay.classList.add("hidden");
 renderAll(); if(window.lucide)lucide.createIcons();
}
function renderAll(){
 try{renderDashboard()}catch(e){} try{renderProducts()}catch(e){} try{renderScannerProducts()}catch(e){}
 try{renderCart()}catch(e){} try{renderCustomers()}catch(e){} try{renderSuppliers()}catch(e){}
 try{renderInvoices()}catch(e){} try{renderRevenue()}catch(e){} try{renderReports()}catch(e){} try{updateLoyaltyBox()}catch(e){} try{handlePaymentMode()}catch(e){}
 nextInv.innerText=nextBillNo();
}
function normalizeBarcode(v){return String(v||"").trim().replace(/\s/g,"");}
function findProductByBarcode(code){let b=normalizeBarcode(code);return products.find(x=>normalizeBarcode(x.barcode)==b);}
function addBySearch(q,barcodeMode=false){
 q=String(q||"").trim();
 const low=q.toLowerCase();
 let p=null;
 if(barcodeMode){
   p=findProductByBarcode(q);
 }else{
   p=products.find((x,idx)=>
     String(idx+1).padStart(4,"0")==low ||
     String(x.sku||"").toLowerCase()==low ||
     String(x.barcode||"").toLowerCase()==low ||
     String(x.name||"").toLowerCase()==low
   );
   if(!p){
     const matches=products.filter(x=>isProductSearchMatch(x,low));
     if(matches.length>=1) p=matches[0];
   }
 }
 if(!p){alert("Product not found");return false}
 if(new Date(p.exp)<new Date()){alert("Expired product cannot be billed");return false}
 if(p.stock<=0){alert("Out of stock");return false}
 let c=cart.find(i=>i.id==p.id);
 if(c){ if(c.qty>=p.stock){alert("Stock limit reached");return false} c.qty++; }
 else cart.push({...p,qty:1});
 renderCart(); renderScannerProducts(); toast(p.name+" added to cart"); return true;
}
function handleProductSearchInput(){
 const el=document.getElementById("scanProductSearch");
 const q=(el?.value||"").trim();
 renderScannerProducts();
 if(q.length<2) return;
 const low=q.toLowerCase();
 const exact=products.find((p,idx)=>String(idx+1).padStart(4,"0")==low || String(p.sku||"").toLowerCase()==low || String(p.barcode||"").toLowerCase()==low || String(p.name||"").toLowerCase()==low);
 const matches=products.filter(p=>isProductSearchMatch(p,low));
 const starts=matches.find(p=>String(p.name||"").toLowerCase().startsWith(low) || String(p.sku||"").toLowerCase().startsWith(low));
 const target= exact || (q.length>=3 && (starts || matches[0]) ? (starts || matches[0]) : null);
 if(target && lastAutoAddValue!==low){
   lastAutoAddValue=low;
   addBySearch(target.sku);
   if(el) el.value="";
   setTimeout(()=>{lastAutoAddValue=""},350);
 }
}
function handleProductSearchKey(e){
 if(e.key==="Enter"){
   e.preventDefault();
   const el=document.getElementById("scanProductSearch");
   const q=(el?.value||"").trim();
   if(q && addBySearch(q)){ if(el) el.value=""; }
 }
}
function qty(id,n){
 let i=cart.find(x=>x.id==id),p=products.find(x=>x.id==id); if(!i)return;
 i.qty+=n; if(i.qty<1)cart=cart.filter(x=>x.id!=id);
 if(i&&i.qty>p.stock){i.qty=p.stock;alert("Available stock only "+p.stock)}
 renderCart();
}

function handlePaymentMode(){
 const panel=document.getElementById("paymentPanel");
 const mode=document.getElementById("payMode")?.value || "Cash";
 if(!panel)return;
 if(mode==="UPI"){
   panel.innerHTML=`<div class="p-4 rounded-2xl bg-blue-50 border border-blue-100 text-sm font-bold text-blue-800">
     <div class="text-lg font-black mb-2">UPI Payment Page</div>
     <div class="grid md:grid-cols-2 gap-3">
       <input id="upiId" class="input" placeholder="UPI ID / Transaction ID">
       <input id="upiMobile" class="input" placeholder="UPI Mobile Number">
     </div>
     <p class="mt-2">After customer pays through UPI, enter transaction ID and generate bill.</p>
   </div>`;
 }else if(mode==="Card"){
   panel.innerHTML=`<div class="p-4 rounded-2xl bg-indigo-50 border border-indigo-100 text-sm font-bold text-indigo-800">
     <div class="text-lg font-black mb-2">Card Payment Page</div>
     <div class="grid md:grid-cols-2 gap-3">
       <input id="cardRef" class="input" placeholder="Card Reference / Approval No">
       <select id="cardType" class="input"><option>Debit Card</option><option>Credit Card</option></select>
     </div>
     <p class="mt-2">After card payment success, enter reference number and generate bill.</p>
   </div>`;
 }else if(mode==="Cash on Delivery"){
   panel.innerHTML=`<div class="p-4 rounded-2xl bg-amber-50 border border-amber-100 text-sm font-bold text-amber-800">
     <div class="text-lg font-black mb-2">Cash on Delivery</div>
     <p>Payment Status: Pending Payment</p>
     <p>Delivery Status: Order Placed</p>
     <p>Customer will know product delivery status from bill: <b>Product Delivery: Order Placed / Delivered</b>.</p>
   </div>`;
 }else{
   panel.innerHTML=`<div class="p-4 rounded-2xl bg-green-50 border border-green-100 text-sm font-bold text-green-800">
     <div class="text-lg font-black mb-2">Cash Payment</div>
     <p>Enter received amount. Return change will calculate automatically.</p>
   </div>`;
 }
}

function totals(){
 let sub=0,gst=0; cart.forEach(i=>{let amount=i.price*i.qty; sub+=amount; gst+=amount*i.gst/100});
 let total=Math.max(0,sub+gst-discount), given=Number(cashReceived.value||0);
 return {sub,gst,discount,total,given,changeReturn:Math.max(0,given-total),remaining:Math.max(0,total-given)};
}
function renderCart(){
 cartBody.innerHTML=cart.map((i,k)=>{
   const lineTotal=i.price*i.qty+(i.price*i.qty*i.gst/100);
   return `<tr class="border-b hover:bg-orange-50"><td class="p-3 font-black">${k+1}</td><td><b>${i.name}</b><br><span class="text-xs text-slate-500">${i.sku} / ${i.unit} / GST ${i.gst}%</span></td><td><div class="flex items-center gap-1"><button onclick="qty('${i.id}',-1)" class="px-2 py-1 bg-slate-200 rounded-xl font-black">−</button><b>${i.qty}</b><button onclick="qty('${i.id}',1)" class="px-2 py-1 bg-orange-200 rounded-xl font-black">+</button></div></td><td>${money(i.price)}</td><td><b>${money(lineTotal)}</b></td><td><button onclick="cart=cart.filter(x=>x.id!='${i.id}');renderCart()" class="text-red-600 font-black">✕</button></td></tr>`
 }).join("") || `<tr><td colspan="6" class="text-center p-6 text-slate-500 font-bold">Cart is empty. Search products from the left side.</td></tr>`;
 let t=totals();
 billSummary.innerHTML=`<div class="flex justify-between"><span>Subtotal</span><span>${money(t.sub)}</span></div><div class="flex justify-between"><span>GST</span><span>${money(t.gst)}</span></div><div class="flex justify-between"><span>Discount / Points</span><span>${money(t.discount)}</span></div><hr><div class="flex justify-between text-2xl text-orange-700"><span>Grand Total</span><span>${money(t.total)}</span></div><div class="flex justify-between text-green-700"><span>Customer Payment</span><span>${money(t.given)}</span></div><div class="flex justify-between text-blue-700"><span>Return change</span><span>${money(t.changeReturn)}</span></div><div class="flex justify-between text-red-700"><span>Remaining balance</span><span>${money(t.remaining)}</span></div>`;
}
function applyCoupon(){
 let code=coupon.value.trim().toUpperCase(), c=coupons.find(x=>x.code==code),t=totals();
 if(!c)return alert("Invalid coupon");
 if(code=="MEMBER5" && (!currentCustomer || currentCustomer.type!="Member"))return alert("MEMBER5 is only for member customers");
 discount=c.type=="percent"?t.sub*c.value/100:c.value; renderCart(); toast("Coupon applied");
}
function findCustomer(){
 currentCustomer=customers.find(c=>c.mobile==custMobile.value.trim())||null;
 customerBox.innerHTML=currentCustomer?`Customer: <b>${currentCustomer.name}</b> | ${currentCustomer.mobile} | ${currentCustomer.type} | Points: ${currentCustomer.points}`:"Customer: Walk-in";
 renderCart(); updateLoyaltyBox();
}
function updateLoyaltyBox(){
 if(!document.getElementById("loyaltyBox"))return;
 if(!currentCustomer){loyaltyBox.innerHTML="Select a customer to see loyalty points."; claimPointsBtn.disabled=true; return;}
 let claim=Math.floor((currentCustomer.points||0)/100)*100;
 loyaltyBox.innerHTML=`Customer Points: <b>${currentCustomer.points||0}</b><br>Claim Value: <b>${money(claim)}</b> (100 points = ₹100)`;
 claimPointsBtn.disabled=(currentCustomer.points||0)<100;
}
function claimCustomerPoints(){
 if(!currentCustomer)return alert("Select customer first");
 if((currentCustomer.points||0)<100)return alert("Minimum 100 points required");
 let claim=Math.floor(currentCustomer.points/100)*100;
 discount+=claim; currentCustomer.claimed=(currentCustomer.claimed||0)+claim; currentCustomer.points=0;
 saveCustomers(); updateLoyaltyBox(); renderCart(); toast("Points claimed successfully");
}
function clearCart(){cart=[];discount=0;coupon.value="";cashReceived.value="";renderCart()}
function checkout(){
 if(cart.length==0)return alert("Cart is empty");
 let mode=payMode.value;
 let tempTotal=totals().total;
 if((mode==="UPI" || mode==="Card") && Number(cashReceived.value||0)<=0){
   cashReceived.value=tempTotal.toFixed(2);
 }
 if(mode==="Cash on Delivery" && Number(cashReceived.value||0)<=0){
   cashReceived.value=0;
 }
 let t=totals(),billNo=nextBillNo();
 if(mode!=="Cash on Delivery" && t.given<=0)return alert("Enter customer amount");
 if(mode==="UPI" && !(document.getElementById("upiId")?.value||"").trim())return alert("Enter UPI transaction ID");
 if(mode==="Card" && !(document.getElementById("cardRef")?.value||"").trim())return alert("Enter card reference number");
 for(let i of cart){let p=products.find(x=>x.id==i.id); if(!p||p.stock<i.qty)return alert(i.name+" stock is not enough")}
 cart.forEach(i=>{let p=products.find(x=>x.id==i.id); p.stock-=i.qty;});
 let paymentRef="";
 if(mode==="UPI") paymentRef=(document.getElementById("upiId")?.value||"").trim();
 if(mode==="Card") paymentRef=(document.getElementById("cardRef")?.value||"").trim();
 let paymentStatus=mode==="Cash on Delivery"?"Pending Payment":"Paid";
 let deliveryStatus=mode==="Cash on Delivery"?"Order Placed":"Product Delivered";
 let inv={no:billNo,date:new Date().toISOString(),customerId:currentCustomer?currentCustomer.id:"",customer:currentCustomer?currentCustomer.name:"Walk-in",mobile:currentCustomer?currentCustomer.mobile:"",mode,paymentRef,paymentStatus,deliveryStatus,items:JSON.parse(JSON.stringify(cart)),subtotal:t.sub,gst:t.gst,discount:t.discount,pointDiscount:0,total:t.total,cashGiven:t.given,changeReturn:t.changeReturn,remaining:t.remaining,shop:{...settings}};
 let arr=getInvoices(); arr.push(inv); setInvoices(arr); saveProducts();
 if(currentCustomer){ if(t.total>=1000) currentCustomer.points += Math.floor(t.total/1000)*100; saveCustomers(); }
 lastInvoice=inv; printInvoice(inv); showSuccess(inv); clearCart(); renderAll(); handlePaymentMode();
}
function showSuccess(inv){
 successText.innerText=`Bill ${inv.no} generated for ${inv.customer}. Payment: ${inv.paymentStatus||"Paid"} | Delivery: ${inv.deliveryStatus||"Product Delivered"}.`;
 successAmount.innerHTML=`<div class="p-3 bg-orange-50 rounded-2xl"><b>Total</b><br>${money(inv.total)}</div><div class="p-3 bg-green-50 rounded-2xl"><b>Payment</b><br>${inv.paymentStatus||"Paid"}</div><div class="p-3 bg-blue-50 rounded-2xl"><b>Delivery</b><br>${inv.deliveryStatus||"Product Delivered"}</div><div class="p-3 bg-red-50 rounded-2xl"><b>Remaining</b><br>${money(inv.remaining)}</div>`;
 successModal.classList.add("show"); if(window.lucide)lucide.createIcons();
}
function buildReceiptHTML(inv){
 const shop=getCurrentShopSettings(inv);
 const itemRows=inv.items.map((i,k)=>{let base=i.price*i.qty,gstAmt=base*i.gst/100,line=base+gstAmt;return `<tr>
  <td style="padding:3px 1px;border-bottom:1px dashed #aaa;vertical-align:top">${k+1}</td>
  <td style="padding:3px 1px;border-bottom:1px dashed #aaa;vertical-align:top"><b>${i.name}</b><br><span style="font-size:8px">${i.sku} | GST ${i.gst}% | ${i.unit}</span></td>
  <td align="center" style="padding:3px 1px;border-bottom:1px dashed #aaa;vertical-align:top">${i.qty}</td>
  <td align="right" style="padding:3px 1px;border-bottom:1px dashed #aaa;vertical-align:top">${Number(i.price).toFixed(2)}</td>
  <td align="right" style="padding:3px 1px;border-bottom:1px dashed #aaa;vertical-align:top"><b>${line.toFixed(2)}</b></td>
 </tr>`}).join("");
 const totalQty=inv.items.reduce((s,i)=>s+Number(i.qty||0),0);
 return `<div style="font-family:'Courier New',monospace;width:76mm;margin:0 auto;padding:8px 6px;color:#111;font-size:10px;line-height:1.25;background:#fff">
 <div style="text-align:center">
  <div style="font-size:20px;font-weight:900;letter-spacing:1px;text-transform:uppercase">${shop.shopName||"SUPERMARKET"}</div>
  <div style="font-size:10px;font-weight:bold">${shop.address||"Tamil Nadu"}</div>
  <div style="font-size:10px">Ph: ${shop.phone||""}</div>
  <div style="font-size:10px">GSTIN: ${shop.gstin||""}</div>
  <div style="margin:5px 0">================================</div>
  <b style="font-size:13px">CUSTOMER BILL</b>
  <div style="margin:5px 0">================================</div>
 </div>
 <table style="width:100%;font-size:10px;border-collapse:collapse;margin-bottom:4px">
  <tr><td><b>Bill No</b></td><td align="right"><b>${inv.no}</b></td></tr>
  <tr><td>Date</td><td align="right">${new Date(inv.date).toLocaleString()}</td></tr>
  <tr><td>Customer</td><td align="right">${inv.customer}</td></tr>
  <tr><td>Mobile</td><td align="right">${inv.mobile||"-"}</td></tr>
  <tr><td>Payment Mode</td><td align="right">${inv.mode}</td></tr>
  <tr><td>Payment Status</td><td align="right"><b>${inv.paymentStatus||"Paid"}</b></td></tr>
  <tr><td>Product Delivery</td><td align="right"><b>${inv.deliveryStatus||"Product Delivered"}</b></td></tr>
  <tr><td>Payment Ref</td><td align="right">${inv.paymentRef||"-"}</td></tr>
 </table>
 <div>--------------------------------</div>
 <table style="width:100%;font-size:9px;border-collapse:collapse;table-layout:fixed">
  <thead><tr><th align="left" style="width:8%">SI</th><th align="left" style="width:44%">Product</th><th style="width:10%">Qty</th><th align="right" style="width:18%">Rate</th><th align="right" style="width:20%">Amount</th></tr></thead>
  <tbody>${itemRows}</tbody>
 </table>
 <div>--------------------------------</div>
 <table style="width:100%;font-size:10px;border-collapse:collapse">
  <tr><td>Total Items</td><td align="right">${inv.items.length}</td></tr>
  <tr><td>Total Qty</td><td align="right">${totalQty}</td></tr>
  <tr><td>Subtotal</td><td align="right">${money(inv.subtotal)}</td></tr>
  <tr><td>GST</td><td align="right">${money(inv.gst)}</td></tr>
  <tr><td>Discount / Points</td><td align="right">${money(inv.discount||0)}</td></tr>
  <tr><td style="font-size:13px;border-top:1px dashed #111;padding-top:4px"><b>GRAND TOTAL</b></td><td align="right" style="font-size:13px;border-top:1px dashed #111;padding-top:4px"><b>${money(inv.total)}</b></td></tr>
  <tr><td>Customer Given</td><td align="right">${money(inv.cashGiven||0)}</td></tr>
  <tr><td>Change Return</td><td align="right">${money(inv.changeReturn||0)}</td></tr>
  <tr><td>Remaining Balance</td><td align="right">${money(inv.remaining||0)}</td></tr>
 </table>
 <div>--------------------------------</div>
 <div style="text-align:center;font-size:10px">Goods once sold will not be taken back.<br><b>THANK YOU! VISIT AGAIN</b></div>
 </div>`;
}
function printInvoice(inv){ invoicePrint.innerHTML=buildReceiptHTML(inv); }
function printLastCustomerBill(){ if(!lastInvoice)return alert("No invoice found"); printInvoice(lastInvoice); setTimeout(()=>window.print(),100); }
function downloadLastInvoicePDF(){downloadLastCustomerBillPDF()}
function downloadLastCustomerBillPDF(){ if(!lastInvoice)return alert("No invoice found"); downloadCustomerBillPDF(lastInvoice); }
function downloadLastTaxInvoicePDF(){ if(!lastInvoice)return alert("No invoice found"); downloadTaxInvoicePDF(lastInvoice); }
function downloadInvoicePDF(inv){downloadCustomerBillPDF(inv)}
function downloadCustomerBillPDF(inv){
 const shop=getCurrentShopSettings(inv);
 const {jsPDF}=window.jspdf;
 const doc=new jsPDF({orientation:"p",unit:"mm",format:[80,220]});
 doc.setFont("courier","normal");
 let y=7;
 const center=(txt,size=10)=>{doc.setFontSize(size);doc.text(String(txt),40,y,{align:"center"});y+=5};
 const line=()=>{doc.setFontSize(8);doc.text("--------------------------------",4,y);y+=4};
 const row=(l,r,bold=false)=>{doc.setFont("courier",bold?"bold":"normal");doc.setFontSize(8);doc.text(String(l),4,y);doc.text(String(r),76,y,{align:"right"});y+=4;doc.setFont("courier","normal")};
 center(shop.shopName||"SuperMart Fresh",12); center(shop.address||"Tamil Nadu",8); center("Ph: "+(shop.phone||""),8); center("GSTIN: "+(shop.gstin||""),8);
 line(); center("CUSTOMER BILL",10); line();
 row("Bill No",inv.no,true); row("Date",new Date(inv.date).toLocaleString()); row("Customer",inv.customer); row("Mobile",inv.mobile||"-"); row("Payment Mode",inv.mode); row("Payment Status",inv.paymentStatus||"Paid"); row("Product Delivery",inv.deliveryStatus||"Product Delivered"); row("Payment Ref",inv.paymentRef||"-"); line();
 doc.setFontSize(7.2);doc.setFont("courier","bold");doc.text("SI Product",4,y);doc.text("Qty",43,y);doc.text("Rate",52,y);doc.text("Amt",76,y,{align:"right"});y+=4;doc.setFont("courier","normal");
 inv.items.forEach((i,k)=>{let amount=i.price*i.qty+(i.price*i.qty*i.gst/100);let name=String(i.name).slice(0,22); if(y>205){doc.addPage([80,220]);y=7} doc.setFontSize(7.2);doc.text(`${k+1} ${name}`,4,y);doc.text(String(i.qty),44,y);doc.text(Number(i.price).toFixed(2),52,y);doc.text(amount.toFixed(2),76,y,{align:"right"});y+=4;doc.setFontSize(6.5);doc.text(`${i.sku} | GST ${i.gst}% | ${i.unit}`,8,y);y+=3.5;});
 line(); row("Total Items",inv.items.length); row("Total Qty",inv.items.reduce((s,i)=>s+Number(i.qty||0),0)); row("Subtotal",moneyText(inv.subtotal)); row("GST",moneyText(inv.gst)); row("Discount/Points",moneyText(inv.discount||0)); row("GRAND TOTAL",moneyText(inv.total),true); row("Customer Given",moneyText(inv.cashGiven||0)); row("Change Return",moneyText(inv.changeReturn||0)); row("Remaining",moneyText(inv.remaining||0)); line(); center("THANK YOU! VISIT AGAIN",9);
 doc.save((inv.no||"invoice")+"-customer-bill.pdf");
}

function enrichInvoiceItem(i){
 const p=products.find(x=>String(x.id||"")==String(i.id||"") || String(x.sku||"").toLowerCase()==String(i.sku||"").toLowerCase() || String(x.barcode||"")==String(i.barcode||"") || String(x.name||"").toLowerCase()==String(i.name||"").toLowerCase());
 return {...(p||{}), ...i, supplier:i.supplier || (p&&p.supplier) || "-", category:i.category || (p&&p.category) || "-", mfg:i.mfg || (p&&p.mfg) || "-", exp:i.exp || (p&&p.exp) || "-", stock:(p&&p.stock!==undefined)?p.stock:(i.stock!==undefined?i.stock:"-")};
}

function downloadTaxInvoicePDF(inv){
 const shop=getCurrentShopSettings(inv);
 const {jsPDF}=window.jspdf;
 const doc=new jsPDF({orientation:"l",unit:"mm",format:"a4"});
 let y=12;
 doc.setFont("helvetica","bold");doc.setFontSize(18);doc.text(shop.shopName||"SuperMart Fresh",148,y,{align:"center"});y+=7;
 doc.setFont("helvetica","normal");doc.setFontSize(10);doc.text(shop.address||"Tamil Nadu",148,y,{align:"center"});y+=5;
 doc.text(`Ph: ${shop.phone||""}    GSTIN: ${shop.gstin||""}`,148,y,{align:"center"});y+=9;
 doc.setFont("helvetica","bold");doc.setFontSize(15);doc.text("SUPERMARKET TAX INVOICE",148,y,{align:"center"});y+=9;
 doc.setFontSize(10);doc.setFont("helvetica","normal");
 doc.text(`Invoice No: ${inv.no}`,14,y);doc.text(`Date: ${new Date(inv.date).toLocaleString()}`,210,y);y+=6;
 doc.text(`Customer: ${inv.customer}`,14,y);doc.text(`Mobile: ${inv.mobile||"-"}`,110,y);doc.text(`Payment: ${inv.mode}`,210,y);y+=8;
 const cols=[14,24,45,70,105,126,150,160,172,184,198,213,228,258];
 doc.setFont("helvetica","bold");doc.setFillColor(255,247,237);doc.rect(12,y,272,9,"F");
 ["SI","SKU","Barcode","Product","Category","Supplier","Qty","Stock","Rate","GST","MFG","EXP","Amount"].forEach((h,i)=>doc.text(h,cols[i],y+6));
 y+=9; doc.setFont("helvetica","normal"); doc.setFontSize(8);
 inv.items.forEach((i,k)=>{
   i=enrichInvoiceItem(i);
   let base=Number(i.price||0)*Number(i.qty||0), gstAmt=base*Number(i.gst||0)/100, line=base+gstAmt;
   if(y>190){doc.addPage();y=14;}
   const row=[String(k+1),String(i.sku||"-"),String(i.barcode||"-"),String(i.name||"-").slice(0,20),String(i.category||"-"),String(i.supplier||"-").slice(0,14),String(i.qty||0),String(i.stock||"-"),moneyText(i.price),String(i.gst||0)+"%",String(i.mfg||"-"),String(i.exp||"-"),moneyText(line)];
   row.forEach((v,idx)=>doc.text(v,cols[idx],y+5));
   doc.line(12,y+7,284,y+7); y+=8;
 });
 y+=4; doc.setFontSize(10); doc.line(180,y,284,y); y+=7;
 const totalQty=inv.items.reduce((s,i)=>s+Number(i.qty||0),0);
 const rows=[["Total Items",inv.items.length],["Total Qty",totalQty],["Subtotal",moneyText(inv.subtotal)],["GST",moneyText(inv.gst)],["Discount / Points",moneyText(inv.discount||0)],["Grand Total",moneyText(inv.total)],["Customer Given",moneyText(inv.cashGiven||0)],["Change Return",moneyText(inv.changeReturn||0)],["Remaining Balance",moneyText(inv.remaining||0)]];
 rows.forEach(([l,r],idx)=>{doc.setFont("helvetica",idx==5?"bold":"normal");doc.text(l,205,y);doc.text(String(r),280,y,{align:"right"});y+=6;});
 doc.setFont("helvetica","bold");doc.text("Thank you for shopping with us!",148,200,{align:"center"});
 doc.save((inv.no||"invoice")+"-tax-invoice.pdf");
}

function renderScannerProducts(){
 let box=document.getElementById("scannerProductList"); if(!box)return;
 let q=(document.getElementById("scanProductSearch")?.value||document.getElementById("billingSearch")?.value||"").toLowerCase().trim();
 let cat=document.getElementById("scanCategoryFilter")?.value||"";
 let stock=document.getElementById("scanStockFilter")?.value||"";
 if(!q && !cat && !stock){
   box.innerHTML=`<div class="md:col-span-2 xl:col-span-3 p-6 rounded-3xl bg-orange-50 border border-orange-100 text-center">
    <h3 class="font-black text-xl text-orange-700">Search products and add them to the bill</h3>
    <p class="text-sm font-bold text-slate-500 mt-1">Enter a product name, SKU, or barcode to add the product automatically to the billing cart.</p>
   </div>`;
   return;
 }
 let arr=products.filter((p,idx)=>{
   let okQ=!q || isProductSearchMatch(p,q);
   let okCat=!cat || p.category==cat;
   let okStock=!stock || (stock=="available"&&p.stock>0) || (stock=="low"&&p.stock>0&&p.stock<=p.lowStock) || (stock=="out"&&p.stock<=0);
   return okQ && okCat && okStock;
 });
 box.innerHTML=`<div class="md:col-span-2 xl:col-span-3 overflow-auto rounded-2xl border bg-white"><table class="w-full text-sm"><thead class="bg-orange-50"><tr><th class="p-3 text-left">SKU / Barcode</th><th class="text-left">Product</th><th>Price</th><th>GST</th><th>Stock</th></tr></thead><tbody>`+arr.map((p,idx)=>`<tr class="border-b hover:bg-orange-50 cursor-pointer" onclick="addBySearch('${p.sku}');document.getElementById('scanProductSearch').value='';renderScannerProducts();"><td class="p-3"><b>${p.sku}</b><br><span class="text-xs text-slate-500">${p.barcode||'-'}</span></td><td><b>${p.name}</b><br><span class="text-xs text-slate-500">${p.category} | ${p.supplier||'-'}</span></td><td class="font-black text-orange-600">${money(p.price)}</td><td>${p.gst||0}%</td><td><span class="badge ${p.stock<=0?'bg-red-100 text-red-700':p.stock<=p.lowStock?'bg-amber-100 text-amber-700':'bg-green-100 text-green-700'}">${p.stock}</span></td></tr>`).join("")+`</tbody></table></div>` || `<div class="p-4 rounded-2xl bg-slate-50 text-slate-500 font-bold">No products found</div>`;
 if(window.lucide)lucide.createIcons();
}
function renderProducts(){
 let q=(pSearch.value||"").toLowerCase(),cf=catFilter.value,sf=supFilter.value;
 let arr=products.filter(p=>(!q||p.name.toLowerCase().includes(q)||p.sku.toLowerCase().includes(q)||String(p.barcode).includes(q)||p.category.toLowerCase().includes(q)||p.name.toLowerCase().includes(q)||p.supplier.toLowerCase().includes(q))&&(!cf||p.category==cf)&&(!sf||p.supplier==sf));
 productBody.innerHTML=arr.map((p,k)=>`<tr class="border-b"><td>${String(k+1).padStart(4,"0")}</td><td><b>${p.sku}</b></td><td><button onclick="showBarcodeImage('${p.id}')" class="btn bg-blue-600 text-white text-xs">View Barcode</button></td><td>${p.name}<br><span class="text-xs">${p.unit}</span></td><td>${p.category}</td><td>${p.supplier}</td><td>${money(p.price)}</td><td><b>${p.gst||0}%</b></td><td><span class="badge ${p.stock<=p.lowStock?'bg-red-100 text-red-700':'bg-green-100 text-green-700'}">${p.stock}</span></td><td>${p.mfg}</td><td>${p.exp}</td><td><button onclick="editProduct('${p.id}')" class="text-blue-600 font-bold">Edit</button> | <button onclick="deleteProduct('${p.id}')" class="text-red-600 font-bold">Delete</button></td></tr>`).join("")||`<tr><td colspan="12" class="text-center text-slate-500 font-bold">No products found</td></tr>`;
 if(window.lucide)lucide.createIcons();
}
function nextSku(){let nums=products.map(p=>Number(String(p.sku||"").replace(/\D/g,""))||1000);return "SKU"+String(Math.max(...nums,1000)+1).padStart(4,"0")}
function nextBarcode(){let nums=products.map(p=>Number(String(p.barcode||"").replace(/\D/g,""))||8909000000000);return String(Math.max(...nums,8909000000000)+1)}
function addNewCategory(){let v=(newCatInput.value||"").trim(); if(!v)return alert("Enter category name"); if(categories.some(c=>c.toLowerCase()==v.toLowerCase()))return alert("Category already exists"); categories.push(v); localStorage.setItem("sm_categories_clean",JSON.stringify(categories)); setupUI(); pc.value=v; autoFillGST(); newCatInput.value=""; toast("New category added")}
function openProductModal(){editId.value="";pn.value="";pu.value="";pp.value="";pst.value="";pl.value="";pmfg.value="";pexp.value="";newCatInput.value="";pbar.value=nextBarcode();clearProductValidation();applyProductDateLimits();autoFillGST();productModal.classList.add("show")}
function closeProductModal(){clearProductValidation();productModal.classList.remove("show")}
function saveProduct(e){
 e.preventDefault();
 autoFillGST();
 if(!validateProductForm()) return;
 let id=editId.value||"P"+String(Date.now()).slice(-5),old=products.find(p=>p.id==id);
 let obj={id,sku:old?old.sku:nextSku(),barcode:old?old.barcode:(pbar.value||nextBarcode()),name:pn.value.trim(),category:pc.value,supplier:ps.value,unit:pu.value,price:+pp.value,gst:defaultGstByCategory(pc.value),stock:+pst.value,lowStock:+pl.value,mfg:pmfg.value,exp:pexp.value};
 let i=products.findIndex(p=>p.id==id); if(i>=0)products[i]=obj; else products.push(obj);
 if(!categories.includes(obj.category)){categories.push(obj.category);localStorage.setItem("sm_categories_clean",JSON.stringify(categories))}
 saveProducts(); closeProductModal(); setupUI(); renderAll(); toast("Product saved with auto GST");
}
function editProduct(id){let p=products.find(x=>x.id==id);openProductModal();editId.value=p.id;pn.value=p.name;pbar.value=p.barcode;pc.value=p.category;ps.value=p.supplier;pu.value=p.unit;pp.value=p.price;pst.value=p.stock;pl.value=p.lowStock;pmfg.value=p.mfg;pexp.value=p.exp;autoFillGST()}
function deleteProduct(id){if(confirm("Delete product?")){products=products.filter(p=>p.id!=id);saveProducts();renderAll()}}

function showBarcodeImage(id){
 let p=products.find(x=>x.id==id);
 if(!p)return alert("Product not found");
 currentBarcodeProduct=p;
 barcodeImageModal.classList.add("show");
 barcodeProductName.innerText=p.name;
 barcodeProductInfo.innerText=`${p.sku} | ${p.unit} | ${money(p.price)} | Stock ${p.stock}`;
 setTimeout(()=>{
   if(typeof JsBarcode!=="undefined"){
     JsBarcode("#barcodeImageSvg", String(p.barcode), {
       format:"CODE128",
       displayValue:false,
       width:1.35,
       height:90,
       margin:10,
       background:"#ffffff",
       lineColor:"#000000"
     });
   }
 },80);
 if(window.lucide)lucide.createIcons();
}
function closeBarcodeImage(){
 barcodeImageModal.classList.remove("show");
}

function downloadCurrentBarcode(){
 if(!currentBarcodeProduct)return alert("Open a product barcode first");
 let svg=document.getElementById("barcodeImageSvg");
 if(!svg)return alert("Barcode not ready");
 let svgData=new XMLSerializer().serializeToString(svg);
 let svgBlob=new Blob([svgData],{type:"image/svg+xml;charset=utf-8"});
 let url=URL.createObjectURL(svgBlob);
 let img=new Image();
 img.onload=function(){
   let canvas=document.createElement("canvas");
   canvas.width=900;
   canvas.height=360;
   let ctx=canvas.getContext("2d");
   ctx.fillStyle="#ffffff";
   ctx.fillRect(0,0,canvas.width,canvas.height);
   ctx.fillStyle="#111827";
   ctx.font="bold 28px Arial";
   ctx.textAlign="center";
   ctx.fillText(currentBarcodeProduct.name,canvas.width/2,45);
   ctx.drawImage(img,90,70,720,210);
   ctx.font="bold 20px Arial";
   ctx.fillText(currentBarcodeProduct.sku+" | "+currentBarcodeProduct.unit+" | "+money(currentBarcodeProduct.price),canvas.width/2,315);
   let a=document.createElement("a");
   a.download=(currentBarcodeProduct.sku||"product")+"-barcode.png";
   a.href=canvas.toDataURL("image/png");
   a.click();
   URL.revokeObjectURL(url);
 };
 img.onerror=function(){URL.revokeObjectURL(url);alert("Barcode download failed")};
 img.src=url;
}

function showBarcodeView(id){let p=products.find(x=>x.id==id);barcodeViewModal.classList.add("show");barcodeViewBody.innerHTML=`<div class="p-5 rounded-2xl bg-slate-50 border"><h3 class="font-black text-xl">${p.name}</h3><p class="font-bold text-slate-600 mt-2">SKU: ${p.sku}</p><p class="font-bold text-slate-600">Barcode: ${p.barcode}</p><p class="font-bold text-slate-600">Manufacturing Date: ${p.mfg}</p><p class="font-bold text-slate-600">Expiry Date: ${p.exp}</p><p class="font-bold text-slate-600">Stock: ${p.stock}</p><button onclick="addBySearch('${p.sku}');closeBarcodeView()" class="btn bg-orange-600 text-white mt-4">Add to Cart</button></div>`}
function closeBarcodeView(){barcodeViewModal.classList.remove("show")}
function openCustomerModal(){customerModal.classList.add("show")}
function closeCustomerModal(){customerModal.classList.remove("show")}
function saveCustomer(e){e.preventDefault(); if(customers.some(c=>c.mobile==cm.value.trim()))return alert("Mobile number already exists"); customers.push({id:"C"+String(customers.length+1).padStart(3,"0"),name:cn.value,mobile:cm.value,type:ct.value,points:0,claimed:0,address:ca.value}); saveCustomers(); closeCustomerModal(); renderAll(); toast("Customer saved")}
function renderCustomers(){let inv=getInvoices();customerCards.innerHTML=customers.map(c=>{let bills=inv.filter(i=>i.mobile==c.mobile),amt=bills.reduce((s,i)=>s+i.total,0);return `<div class="card p-5"><h3 class="font-black text-xl">${c.name}</h3><p>${c.mobile}</p><p>${c.type} | Points: <b>${c.points}</b> | Claimed: <b>${money(c.claimed||0)}</b></p><p>Total Bills: <b>${bills.length}</b></p><p>Purchase: <b>${money(amt)}</b></p><button onclick="invoiceSearch.value='${c.mobile}';document.querySelector('[data-page=invoices]').click()" class="btn bg-orange-600 text-white mt-3">View Bills</button></div>`}).join("")}
function renderSuppliers(){
 supplierList.innerHTML=suppliers.map(s=>{
  const supplied=products.filter(p=>p.supplier==s);
  const value=supplied.reduce((a,p)=>a+(Number(p.price)||0)*(Number(p.stock)||0),0);
  const names=supplied.slice(0,4).map(p=>p.name).join(', ') || 'No supplied products';
  const more=supplied.length>4?` +${supplied.length-4} more`:'';
  return `<div class="p-5 rounded-2xl bg-orange-50 border border-orange-100 shadow-sm">
    <div class="flex items-start justify-between gap-3">
      <div><h3 class="font-black text-lg">${s}</h3><p class="text-xs font-bold text-slate-500">Product Supplier</p></div>
      <span class="badge bg-green-100 text-green-700">Active</span>
    </div>
    <div class="mt-4 grid grid-cols-2 gap-3 text-sm">
      <p><span class="text-slate-500">Supplied Products</span><br><b>${supplied.length}</b></p>
      <p><span class="text-slate-500">Inventory Value</span><br><b>${money(value)}</b></p>
    </div>
    <p class="text-sm mt-3"><span class="text-slate-500 font-bold">Products:</span> ${names}${more}</p>
    <div class="flex gap-2 mt-4">
      <button onclick="editSupplier('${String(s).replace(/'/g,"\\'")}')" class="btn bg-blue-600 text-white text-sm">Edit Supplier</button>
      <button onclick="viewSupplierProducts('${String(s).replace(/'/g,"\\'")}')" class="btn bg-slate-900 text-white text-sm">View Products</button>
    </div>
  </div>`;
 }).join('') || `<div class="p-5 text-center text-slate-500 font-bold">No suppliers found</div>`;
}
function editSupplier(oldName){
 const newName=prompt('Enter supplier name', oldName);
 if(newName===null)return;
 const clean=newName.trim();
 if(!clean)return alert('Supplier name is required');
 if(clean.toLowerCase()!==oldName.toLowerCase() && suppliers.some(s=>s.toLowerCase()==clean.toLowerCase()))return alert('Supplier already exists');
 suppliers=suppliers.map(s=>s===oldName?clean:s);
 products=products.map(p=>p.supplier===oldName?{...p,supplier:clean}:p);
 saveProducts(); saveSuppliers(); renderAll(); toast('Supplier updated successfully');
}
function viewSupplierProducts(name){
 document.querySelector('[data-page=products]').click();
 if(typeof supFilter!=='undefined' && supFilter){supFilter.value=name; renderProducts();}
}
function getInvoiceFiltered(){let q=(invoiceSearch?.value||"").toLowerCase(),from=invoiceFrom?.value||"",to=invoiceTo?.value||"";return getInvoices().filter(i=>{let d=new Date(i.date);return (!q||i.no.toLowerCase().includes(q)||i.customer.toLowerCase().includes(q)||String(i.mobile).includes(q))&&(!from||d>=new Date(from+"T00:00:00"))&&(!to||d<=new Date(to+"T23:59:59"))})}
function setInvoicePeriod(){let p=invoicePeriod.value,now=new Date(),start="",end=""; if(p=="today")start=end=now.toISOString().slice(0,10); else if(p=="week"){let s=new Date(now);s.setDate(now.getDate()-6);start=s.toISOString().slice(0,10);end=now.toISOString().slice(0,10)} else if(p=="month"){let s=new Date(now.getFullYear(),now.getMonth(),1);start=s.toISOString().slice(0,10);end=now.toISOString().slice(0,10)} invoiceFrom.value=start;invoiceTo.value=end;renderInvoices()}
function clearInvoiceFilter(){invoiceSearch.value="";invoicePeriod.value="";invoiceFrom.value="";invoiceTo.value="";renderInvoices()}
function renderInvoices(){let arr=getInvoiceFiltered();invoiceBody.innerHTML=arr.map(i=>`<tr class="border-b"><td class="font-black">${i.no}</td><td>${new Date(i.date).toLocaleString()}</td><td>${i.customer}</td><td>${i.mobile||"-"}</td><td>${i.mode}</td><td>${money(i.total)}</td><td>${money(i.cashGiven||0)}</td><td>${money(i.changeReturn||0)}</td><td>${money(i.remaining||0)}</td><td><button onclick='lastInvoice=${JSON.stringify(i)};printLastCustomerBill()' class="text-blue-600 font-bold">Print Bill</button> | <button onclick='downloadCustomerBillPDF(${JSON.stringify(i)})' class="text-orange-600 font-bold">Customer PDF</button> | <button onclick='downloadTaxInvoicePDF(${JSON.stringify(i)})' class="text-slate-900 font-bold">Invoice PDF</button></td></tr>`).join("")||`<tr><td colspan="10" class="text-center text-slate-500 font-bold">No invoices found</td></tr>`}
function downloadInvoiceFilterCSV(){let rows=getInvoiceFiltered();if(!rows.length)return alert("No invoice data");let simple=rows.map(i=>({InvNo:i.no,Date:new Date(i.date).toLocaleString(),Customer:i.customer,Mobile:i.mobile,Mode:i.mode,Total:i.total}));let csv=[Object.keys(simple[0]).join(",")].concat(simple.map(o=>Object.values(o).map(v=>`"${v}"`).join(","))).join("\n");let a=document.createElement("a");a.href=URL.createObjectURL(new Blob([csv],{type:"text/csv"}));a.download="invoice-filter.csv";a.click()}
function exportInvoiceFilterPDF(){const {jsPDF}=window.jspdf;let rows=getInvoiceFiltered();if(!rows.length)return alert("No invoice data");let doc=new jsPDF();doc.text("Bill Filter Report",10,10);let y=22;rows.forEach((i,k)=>{doc.text(`${k+1}. ${i.no} | ${i.customer} | Rs.${i.total.toFixed(2)}`,10,y);y+=8});doc.save("bill-filter-report.pdf")}
function renderDashboard(){let inv=getInvoices(),todayStr=new Date().toDateString(),todayAmt=inv.filter(i=>new Date(i.date).toDateString()==todayStr).reduce((s,i)=>s+i.total,0);todaySales.innerText=money(todayAmt);totalProducts.innerText=products.length;invoiceCount.innerText=inv.length;customerCount.innerText=customers.length;let low=products.filter(p=>p.stock<=p.lowStock);lowStockCount.innerText=low.length;lowStockList.innerHTML=low.map(p=>`<div class="p-3 rounded-xl bg-red-50 border border-red-100"><b>${p.name}</b><br><span class="text-red-600 font-black">Stock: ${p.stock}</span></div>`).join("")||"No low stock";drawCharts()}
function renderRevenue(){let inv=getInvoices(),now=new Date(),today=now.toDateString();revToday.innerText=money(inv.filter(i=>new Date(i.date).toDateString()==today).reduce((s,i)=>s+i.total,0));revWeek.innerText=money(inv.filter(i=>(now-new Date(i.date))/(864e5)<=7).reduce((s,i)=>s+i.total,0));revMonth.innerText=money(inv.filter(i=>new Date(i.date).getMonth()==now.getMonth()).reduce((s,i)=>s+i.total,0));revProfit.innerText=money(Number(revMonth.innerText.replace("₹",""))*0.18);drawCharts()}
function chart(id,type,labels,data,label="Value"){let el=document.getElementById(id);if(!el)return;if(charts[id])charts[id].destroy();charts[id]=new Chart(el,{type,data:{labels,datasets:[{label,data,borderWidth:2}]},options:{responsive:true,plugins:{legend:{display:type=="doughnut"}}}})}
function drawCharts(){let cats=[...new Set(products.map(p=>p.category))];chart("catChart","bar",cats,cats.map(c=>products.filter(p=>p.category==c).reduce((s,p)=>s+p.stock,0)));let inv=getInvoices(),modes=["Cash","UPI","Card"];chart("payChart","doughnut",modes,modes.map(m=>inv.filter(i=>i.mode==m).reduce((s,i)=>s+i.total,0)));chart("dailyChart","line",[...Array(7)].map((_,i)=>{let d=new Date();d.setDate(d.getDate()-6+i);return d.toLocaleDateString()}),[...Array(7)].map((_,i)=>{let d=new Date();d.setDate(d.getDate()-6+i);return inv.filter(x=>new Date(x.date).toLocaleDateString()==d.toLocaleDateString()).reduce((s,x)=>s+x.total,0)}));let sold={};
inv.forEach(i=>(i.items||[]).forEach(p=>{sold[p.name]=(sold[p.name]||0)+Number(p.qty||0)}));
let top=Object.entries(sold).sort((a,b)=>b[1]-a[1]).slice(0,5);
chart("collectChart","bar",top.map(x=>x[0]),top.map(x=>x[1]),"Best Selling");}
function getReportFiltered(){
 let q=(document.getElementById("reportCustomer")?.value||"").toLowerCase().trim();
 let from=document.getElementById("reportFrom")?.value||"";
 let to=document.getElementById("reportTo")?.value||"";
 let mode=document.getElementById("reportMode")?.value||"";
 return getInvoices().filter(i=>{
   let d=new Date(i.date);
   return (!q||String(i.no||"").toLowerCase().includes(q)||String(i.customer||"").toLowerCase().includes(q)||String(i.mobile||"").includes(q)) &&
          (!from||d>=new Date(from+"T00:00:00")) && (!to||d<=new Date(to+"T23:59:59")) && (!mode||i.mode==mode);
 });
}
function renderReports(){
 let arr=getReportFiltered();
 reportBillCount.innerText=arr.length;
 reportRevenue.innerText=money(arr.reduce((s,i)=>s+Number(i.total||0),0));
 reportGst.innerText=money(arr.reduce((s,i)=>s+Number(i.gst||0),0));
 reportDiscount.innerText=money(arr.reduce((s,i)=>s+Number(i.discount||0),0));
 let body=document.getElementById("reportBody");
 if(body){
   body.innerHTML=arr.map(i=>`<tr class="border-b hover:bg-orange-50"><td class="p-3 font-black">${i.no}</td><td>${new Date(i.date).toLocaleString()}</td><td>${i.customer||"Walk-in"}</td><td>${i.mobile||"-"}</td><td>${i.mode||"-"}</td><td>${money(i.subtotal||0)}</td><td>${money(i.gst||0)}</td><td>${money(i.discount||0)}</td><td class="font-black text-orange-700">${money(i.total||0)}</td><td>${money(i.cashGiven||0)}</td><td>${money(i.changeReturn||0)}</td></tr>`).join("") || `<tr><td colspan="11" class="p-5 text-center text-slate-500 font-bold">No report data found</td></tr>`;
 }
}
function downloadCSV(type){let rows=type=="products"?products:getInvoices();let csv=[Object.keys(rows[0]).join(",")].concat(rows.map(o=>Object.values(o).map(v=>`"${typeof v=="object"?JSON.stringify(v).replaceAll('"','""'):v}"`).join(","))).join("\n");let a=document.createElement("a");a.href=URL.createObjectURL(new Blob([csv]));a.download=type+".csv";a.click()}
function exportProductsPDF(){
 const {jsPDF}=window.jspdf;
 let q=(pSearch?.value||"").toLowerCase(),cf=catFilter?.value||"",sf=supFilter?.value||"";
 let arr=products.filter((p,idx)=>{
   let itemNo=String(idx+1).padStart(4,"0");
   return (!q||p.name.toLowerCase().includes(q)||p.sku.toLowerCase().includes(q)||String(p.barcode).includes(q)||p.category.toLowerCase().includes(q)||p.supplier.toLowerCase().includes(q)||itemNo.includes(q))&&(!cf||p.category==cf)&&(!sf||p.supplier==sf);
 });
 if(!arr.length)return alert("No product data for PDF");
 let doc=new jsPDF();
 doc.setFontSize(14); doc.text("Product Filter Report",10,10);
 doc.setFontSize(9);
 let y=20;
 arr.forEach((p,i)=>{
   if(y>280){doc.addPage();y=15}
   doc.text(`${i+1}. ${p.sku} | ${p.name} | ${p.category} | ${p.supplier} | Rs.${p.price} | Stock:${p.stock} | MFG:${p.mfg} | EXP:${p.exp}`,10,y);
   y+=7;
 });
 doc.save("filtered-products.pdf");
}

function setCameraStatus(text,ok=true){cameraStatus.innerText=text;cameraStatus.className=ok?"mt-3 px-4 py-2 rounded-2xl bg-green-100 text-green-700 text-sm font-black inline-block":"mt-3 px-4 py-2 rounded-2xl bg-red-100 text-red-700 text-sm font-black inline-block"}
async function openProfessionalScanner(){scannerOverlay.classList.add("show");if(window.lucide)lucide.createIcons();await startCameraScanner()}
async function closeProfessionalScanner(){try{if(cameraScanner){await cameraScanner.stop();cameraScanner.clear()}}catch(e){}scannerOverlay.classList.remove("show");expectedScanProductId=null;setCameraStatus("Scanner Ready",true)}
async function restartProfessionalScanner(){try{if(cameraScanner){await cameraScanner.stop();cameraScanner.clear()}}catch(e){}cameraResult.innerText="Ready to scan";await startCameraScanner()}
async function startCameraScanner(){if(typeof Html5Qrcode==="undefined"){alert("Internet on and use Live Server.");return}try{cameraResult.innerText="Scanning...";setCameraStatus("Camera Scanning...",true);try{if(cameraScanner){await cameraScanner.stop();cameraScanner.clear()}}catch(e){}cameraScanner=new Html5Qrcode("reader");cameraBusy=false;const formats=[Html5QrcodeSupportedFormats.CODE_128,Html5QrcodeSupportedFormats.EAN_13,Html5QrcodeSupportedFormats.EAN_8,Html5QrcodeSupportedFormats.UPC_A,Html5QrcodeSupportedFormats.UPC_E,Html5QrcodeSupportedFormats.CODE_39,Html5QrcodeSupportedFormats.CODE_93,Html5QrcodeSupportedFormats.ITF].filter(Boolean);await cameraScanner.start({facingMode:"user"},{fps:15,qrbox:{width:340,height:150},aspectRatio:1.777,formatsToSupport:formats},function(decodedText){if(cameraBusy)return;cameraBusy=true;let p=findProductByBarcode(decodedText);
if(p){
 if(expectedScanProductId && p.id!==expectedScanProductId){
   cameraResult.innerHTML=`<span class="text-red-600">Different product scanned:</span> ${p.name}`;
   setCameraStatus("Different Product",false);
 }else{
   addBySearch(decodedText,true);
   cameraResult.innerHTML=`<span class="text-green-700">Added to cart:</span> ${p.name}`;
   setCameraStatus("Product Added",true);
 }
}else{
 cameraResult.innerHTML=`<span class="text-red-600">Product not found</span>`;
 setCameraStatus("Not Found",false);
}setTimeout(()=>{cameraBusy=false;cameraResult.innerText="Scanning next product...";setCameraStatus("Camera Scanning...",true)},1300)},function(){})}catch(e){cameraResult.innerText="Please allow camera permission";setCameraStatus("Camera Permission Failed",false)}}
async function stopCameraScanner(){await closeProfessionalScanner()}
init();


// Strong product form date validation hooks
document.addEventListener("DOMContentLoaded",()=>{
 ["pn","pu","pc","ps","pp","pst","pl","pmfg","pexp"].forEach(id=>{
  const el=document.getElementById(id);
  if(el) el.addEventListener("input",()=>el.classList.remove("border-red-500","ring-2","ring-red-200"));
 });
 const m=document.getElementById("pmfg"), e=document.getElementById("pexp");
 if(m) m.addEventListener("change",()=>{ if(e && m.value){ const d=new Date(m.value+"T00:00:00"); d.setDate(d.getDate()+1); e.min=d.toISOString().split("T")[0]; } });
});


function toISODate(d){ return d.toISOString().split("T")[0]; }
function applyProductDateLimits(){
 const t=todayOnly();
 const yesterday=new Date(t); yesterday.setDate(t.getDate()-1);
 const tomorrow=new Date(t); tomorrow.setDate(t.getDate()+1);
 const m=document.getElementById("pmfg"), e=document.getElementById("pexp");
 if(m) m.max=toISODate(yesterday);
 if(e) e.min=toISODate(tomorrow);
}
document.addEventListener("DOMContentLoaded",()=>{
 applyProductDateLimits();
 ["pn","pu","pc","ps","pp","pst","pl","pmfg","pexp"].forEach(id=>{
   const el=document.getElementById(id);
   if(el) el.addEventListener("input",()=>{el.classList.remove("border-red-500","ring-2","ring-red-200"); const old=document.getElementById("productValidationBox"); if(old) old.remove();});
 });
});
