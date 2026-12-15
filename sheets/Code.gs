/** @OnlyCurrentDoc */
const SECTIONS={masks:'الماسكات',puppets:'عرائس اليد',games:'الألعاب',materials:'الخامات',tools:'الأدوات',av:'صوتيات ومرئيات',paper:'ورقيات',supplies:'مستهلكات',costumes:'أزياء الشخصيات',other:'أخرى'};
const PERIODS={week:'أسبوعي',occasion:'مناسبات'};
const STATES={pending:'في انتظار الموافقة',approved:'تمت الموافقة',handed_over:'تم التسليم',returned:'تم الإرجاع',cancelled:'ملغي',consumed:'تم الاستهلاك',unreserved:'بدون حجز'};
function onOpen(){
  SpreadsheetApp.getUi().createMenu('بصلئيل')
    .addItem('تحديث الآن','refresh')
    .addItem('تفعيل التحديث التلقائي كل ١٥ دقيقة','install')
    .addToUi();
}
function install(){
  refresh();
  for(const t of ScriptApp.getProjectTriggers())if(t.getHandlerFunction()==='refresh')ScriptApp.deleteTrigger(t);
  ScriptApp.newTrigger('refresh').timeBased().everyMinutes(15).create();
}
function refresh(){
  const lock=LockService.getScriptLock();if(!lock.tryLock(5000))return;
  try{
    const props=PropertiesService.getScriptProperties();
    const url=props.getProperty('EXPORT_URL'), token=props.getProperty('EXPORT_TOKEN');
    if(!url || !/^https:\/\/[a-z0-9]+\.supabase\.co\/functions\/v1\/sheet-export$/.test(url) || !token || token.length<32)throw Error('Missing or invalid sync settings');
    const hit=UrlFetchApp.fetch(url,{headers:{Authorization:'Bearer '+token},followRedirects:false,muteHttpExceptions:true});
    if(hit.getResponseCode()!==200)throw Error('Refresh failed: HTTP '+hit.getResponseCode());
    const data=JSON.parse(hit.getContentText());
    if(!Array.isArray(data.requests)||!Array.isArray(data.stock))throw Error('Unexpected export response');
    const file=SpreadsheetApp.getActiveSpreadsheet();
    if(!file)throw Error('Spreadsheet unavailable');
    const stock=new Map(data.stock.map(x=>[x.id,x]));
    const lines=[['معرّف الطلب','البند','وقت الإرسال','الخادم','الفترة','تاريخ الخدمة','الدرس','المناسبة','المعاد','الفقرة','القطاع','القسم','العنصر','الكمية','الحالة','المحجوز','المتاح الآن','التفاصيل']];
    const summary=new Map();
    for(const r of data.requests) r.items.forEach((x,index)=>{
      lines.push([r.id,index+1,Utilities.formatDate(new Date(r.created_at),'Africa/Cairo','yyyy-MM-dd HH:mm'),r.requester_name,PERIODS[r.period],r.needed_on,r.lesson,r.occasion_name,r.occasion_time,r.occasion_segment,r.sector,SECTIONS[x.category],x.item_name,x.quantity??'لا يوجد',STATES[x.state],['pending','approved','handed_over'].includes(x.state)?x.quantity:0,stock.get(x.item_id)?.available??'',x.details]);
      if(x.state==='cancelled')return;
      const key=JSON.stringify([r.lesson.trim().replace(/\s+/g,' ').toLowerCase(),x.item_id||x.category+'|'+x.item_name.trim().toLowerCase()]);
      if(!summary.has(key))summary.set(key,[r.lesson,SECTIONS[x.category],x.item_name,0,0]);
      const entry=summary.get(key);if(x.quantity==null)entry[4]++;else entry[3]+=x.quantity;
    });
    const lessons=[['الدرس','القسم','العنصر','إجمالي الكمية المطلوبة','بنود بدون عدد'],...[...summary.values()].sort((a,b)=>a[0].localeCompare(b[0],'ar')||a[2].localeCompare(b[2],'ar'))];
    const inventory=[['القسم','العنصر','الإجمالي','المحجوز أو المسلَّم','المتاح الآن'],...data.stock.map(x=>[SECTIONS[x.category],x.title,x.total,x.held,x.available])];
    replaceTab_(file,'الطلبات',lines);replaceTab_(file,'ملخص الدروس',lessons);replaceTab_(file,'المخزون',inventory);
    replaceTab_(file,'حالة التحديث',[['آخر مزامنة بتوقيت القاهرة'],[Utilities.formatDate(new Date(data.refreshed_at),'Africa/Cairo','yyyy-MM-dd HH:mm:ss')]]);
  }finally{lock.releaseLock();}
}
function safeCell_(value){return typeof value==='string'&&/^\s*[=+\-@＝＋－＠]/u.test(value)?"'"+value:(value??'');}
function replaceTab_(file,name,data){
  const tab=file.getSheetByName(name)||file.insertSheet(name);const previous=tab.getLastRow(), width=data[0].length;
  if(tab.getMaxRows()<data.length)tab.insertRowsAfter(tab.getMaxRows(),data.length-tab.getMaxRows());
  if(tab.getMaxColumns()<width)tab.insertColumnsAfter(tab.getMaxColumns(),width-tab.getMaxColumns());
  tab.getRange(1,1,data.length,width).setValues(data.map(row=>row.map(safeCell_)));
  if(previous>data.length)tab.getRange(data.length+1,1,previous-data.length,width).clearContent();
  tab.setRightToLeft(true);tab.setFrozenRows(1);tab.getRange(1,1,1,width).setFontWeight('bold');
}
