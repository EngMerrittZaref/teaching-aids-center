self.addEventListener('install', ()=>self.skipWaiting());
self.addEventListener('activate', event=>event.waitUntil(self.clients.claim()));
// Nothing from the signed-in site is cached. Requests and inventory require the network.
self.addEventListener('fetch', event=>{
  if(event.request.mode==='navigate' && new URL(event.request.url).origin===self.location.origin){
    event.respondWith(fetch(event.request).catch(()=>new Response('<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>مركز بصلئيل</title><p>مفيش اتصال بالإنترنت. اتصل بالإنترنت وحاول تاني.</p></html>',{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}})));
  }
});
