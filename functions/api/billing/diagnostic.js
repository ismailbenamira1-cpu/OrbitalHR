// Temporary diagnostic retired. No credentials or upstream requests are accepted.
export function onRequest(){return new Response(null,{status:404,headers:{'Cache-Control':'no-store'}});}
