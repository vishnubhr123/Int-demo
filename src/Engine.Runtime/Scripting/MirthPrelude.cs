using System.Text;
using System.Text.RegularExpressions;
namespace Engine.Runtime.Scripting;

/// <summary>
/// Mirth Connect scripts read messages as E4X XML: msg['PID']['PID.5']['PID.5.1'].toString().
/// This is a compact E4X-style object model for the JavaScript engine, plus Mirth's script globals.
/// </summary>
public static class MirthPrelude
{
    public const string Js = """
        var __X = (function(){
          function Node(n){ this.n=n; this.a={}; this.t=''; this.c=[]; this.p=null; }
          function build(o,p){ var x=new Node(o.n); x.a=o.a||{}; x.t=(o.t===undefined?'':o.t); x.p=p||null; var cs=o.c||[]; for(var i=0;i<cs.length;i++) x.c.push(build(cs[i],x)); return x; }
          function esc(s){ return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
          function escA(s){ return esc(s).replace(/"/g,'&quot;'); }
          function xml(x){ var s='<'+x.n; for(var k in x.a) s+=' '+k+'="'+escA(x.a[k])+'"'; if(!x.c.length && x.t==='') return s+'/>'; s+='>'; if(x.c.length){ for(var i=0;i<x.c.length;i++) s+=xml(x.c[i]); } else s+=esc(x.t); return s+'</'+x.n+'>'; }
          function txt(x){ return x.c.length ? xml(x) : x.t; }
          function allText(x){ if(!x.c.length) return x.t; var s=''; for(var i=0;i<x.c.length;i++) s+=allText(x.c[i]); return s; }
          function str(items){ if(items.length===0) return ''; if(items.length===1) return txt(items[0]); return items.map(txt).join('\n'); }
          function copy(x,p){ var y=new Node(x.n); y.p=p||null; y.t=x.t; for(var k in x.a) y.a[k]=x.a[k]; for(var i=0;i<x.c.length;i++) y.c.push(copy(x.c[i],y)); return y; }
          function toObj(x){ var o={n:x.n}; var hasA=false; var a={}; for(var k in x.a){ a[k]=x.a[k]; hasA=true; } if(hasA) o.a=a; if(x.c.length){ o.c=x.c.map(toObj); } else if(x.t!=='') o.t=x.t; return o; }
          function isList(v){ return v!==null && typeof v==='object' && v.__items!==undefined; }
          function assign(node,v){
            if(isList(v)){ var s=v.__items[0]; if(!s){ node.t=''; node.c=[]; return; } node.t=s.t; node.a={}; for(var k in s.a) node.a[k]=s.a[k]; node.c=[]; for(var i=0;i<s.c.length;i++) node.c.push(copy(s.c[i],node)); }
            else { node.t=(v===null||v===undefined)?'':String(v); node.c=[]; }
          }
          function flatKids(items,name){ var out=[]; for(var i=0;i<items.length;i++){ var cs=items[i].c; for(var j=0;j<cs.length;j++) if(name===null||cs[j].n===name) out.push(cs[j]); } return out; }
          function desc(x,name,out){ for(var i=0;i<x.c.length;i++){ if(name===null||x.c[i].n===name) out.push(x.c[i]); desc(x.c[i],name,out); } return out; }
          function L(items, mk){
            var ensure=function(){ if(items.length===0){ if(!mk) throw new Error('XML node does not exist.'); var made=mk(); for(var i=0;i<made.length;i++) items.push(made[i]); } return items; };
            var kid=function(name){ var out=flatKids(items,name); return L(out,function(){ var ps=ensure(); var n=new Node(name); n.p=ps[0]; ps[0].c.push(n); return [n]; }); };
            var methods={
              toString:function(){ return str(items); }, valueOf:function(){ return str(items); },
              toXMLString:function(){ return items.map(xml).join('\n'); },
              length:function(){ return items.length; }, __len:function(){ return items.length; },
              name:function(){ return items.length?items[0].n:null; }, localName:function(){ return items.length?items[0].n:null; },
              children:function(){ return L(flatKids(items,null)); },
              elements:function(n){ return L(flatKids(items,n===undefined?null:String(n))); },
              child:function(k){ return typeof k==='number'?L(flatKids(items,null).slice(k,k+1)):kid(String(k)); },
              text:function(){ return items.map(allText).join(''); },
              attribute:function(n){ return items.length&&items[0].a[n]!==undefined?String(items[0].a[n]):''; },
              attributes:function(){ var o=[]; if(items.length) for(var k in items[0].a) o.push(items[0].a[k]); return o; },
              descendants:function(n){ var out=[]; for(var i=0;i<items.length;i++) desc(items[i],n===undefined?null:String(n),out); return L(out); },
              appendChild:function(v){ var p=ensure()[0]; if(isList(v)){ for(var i=0;i<v.__items.length;i++) p.c.push(copy(v.__items[i],p)); } else { var n=new Node('text'); p.t=(p.t||'')+String(v); } return proxy; },
              prependChild:function(v){ var p=ensure()[0]; if(isList(v)){ var cs=v.__items.map(function(x){return copy(x,p);}); p.c=cs.concat(p.c); } return proxy; },
              insertChildAfter:function(ref,v){ var p=ensure()[0]; var at=ref&&isList(ref)&&ref.__items[0]?p.c.indexOf(ref.__items[0]):-1; if(isList(v)) p.c.splice(at+1,0,copy(v.__items[0],p)); return proxy; },
              insertChildBefore:function(ref,v){ var p=ensure()[0]; var at=ref&&isList(ref)&&ref.__items[0]?p.c.indexOf(ref.__items[0]):p.c.length; if(isList(v)) p.c.splice(at,0,copy(v.__items[0],p)); return proxy; },
              replace:function(k,v){ var p=ensure()[0]; var ex=p.c.filter(function(c){return c.n===String(k);})[0]; if(ex) assign(ex,v); else { var n=new Node(String(k)); n.p=p; p.c.push(n); assign(n,v);} return proxy; },
              setChildren:function(v){ var p=ensure()[0]; p.c=[]; p.t=''; if(isList(v)) for(var i=0;i<v.__items.length;i++) p.c.push(copy(v.__items[i],p)); else p.t=String(v); return proxy; },
              copy:function(){ return L(items.map(function(x){return copy(x,null);})); },
              hasOwnProperty:function(k){ return /^\d+$/.test(k)?Number(k)<items.length:flatKids(items,k).length>0; },
              hasSimpleContent:function(){ return items.length>0 && items.every(function(x){return x.c.length===0;}); },
              hasComplexContent:function(){ return items.some(function(x){return x.c.length>0;}); },
              contains:function(v){ return str(items)===String(v); },
              nodeKind:function(){ return 'element'; }, parent:function(){ return items.length&&items[0].p?L([items[0].p]):undefined; },
            childIndex:function(){ return items.length&&items[0].p?items[0].p.c.indexOf(items[0]):-1; },
              normalize:function(){ return proxy; }, setName:function(n){ for(var i=0;i<items.length;i++) items[i].n=String(n); },
              namespace:function(){ return ''; }, addNamespace:function(){ return proxy; }, setNamespace:function(){ return proxy; }
            };
            var proxy=new Proxy({}, {
              get:function(t,k){
                if(typeof k==='symbol'){ if(k===Symbol.toPrimitive) return function(){ return str(items); }; return undefined; }
                if(k==='__items') return items;
                if(Object.prototype.hasOwnProperty.call(methods,k)) return methods[k];
                if(/^\d+$/.test(k)){ var i=Number(k); return L(items[i]?[items[i]]:[], function(){ var base=ensure()[0]; var par=base.p; var made=[]; while(par && flatKids([par],base.n).length<=i){ var n=new Node(base.n); n.p=par; par.c.push(n); made=[n]; } return made.length?made:[base]; }); }
                if(k.charAt(0)==='@') return items.length&&items[0].a[k.slice(1)]!==undefined?String(items[0].a[k.slice(1)]):'';
                if(k==='*') return L(flatKids(items,null));
                if(k==='constructor'||k==='then'||k==='toJSON') return undefined;
                return kid(k);
              },
              set:function(t,k,v){
                if(typeof k==='symbol') return true;
                if(/^\d+$/.test(k)){ var i=Number(k); var node=items[i];
                  // x.a[i] = v: creates a, and siblings up to index i, as E4X does (ensure() may already have created the first one)
                  if(!node){ var base=ensure()[0]; node=items[i]; if(!node){ var par=base.p;
                    if(!par) node=base; else { while(flatKids([par],base.n).length<=i){ var n=new Node(base.n); n.p=par; par.c.push(n); } node=flatKids([par],base.n)[i]; } } }
                  assign(node,v); return true; }
                if(k.charAt(0)==='@'){ var ps=ensure(); for(var j=0;j<ps.length;j++) ps[j].a[k.slice(1)]=String(v); return true; }
                var p=ensure()[0]; var ex=p.c.filter(function(c){return c.n===k;})[0];
                if(ex) assign(ex,v); else { var nn=new Node(k); nn.p=p; p.c.push(nn); assign(nn,v); }
                return true;
              },
              deleteProperty:function(t,k){
                if(/^\d+$/.test(k)){ var x=items[Number(k)]; if(x&&x.p){ var ix=x.p.c.indexOf(x); if(ix>=0) x.p.c.splice(ix,1); } return true; }
                if(k.charAt(0)==='@'){ for(var a=0;a<items.length;a++) delete items[a].a[k.slice(1)]; return true; }
                for(var i=0;i<items.length;i++) items[i].c=items[i].c.filter(function(c){return c.n!==k;});
                return true;
              },
              has:function(t,k){ if(k==='__items') return true; if(/^\d+$/.test(k)) return Number(k)<items.length; if(Object.prototype.hasOwnProperty.call(methods,k)) return true; return flatKids(items,k).length>0; },
              ownKeys:function(){ return items.map(function(x,i){return String(i);}); },
              getOwnPropertyDescriptor:function(t,k){ return /^\d+$/.test(k)&&Number(k)<items.length?{value:L([items[Number(k)]]),enumerable:true,configurable:true,writable:true}:undefined; }
            });
            return proxy;
          }
          return {
            fromTree:function(json){ return L([build(JSON.parse(json),null)]); },
            toTree:function(v){ if(!isList(v)) return JSON.stringify({n:'raw',t:String(v)}); return JSON.stringify(toObj(v.__items[0])); },
            each:function(v){ if(isList(v)) return v.__items.map(function(i){return L([i]);}); if(Array.isArray(v)) return v; if(v&&typeof v==='object'){ if(typeof v.hasNext==='function'){ var a=[]; while(v.hasNext()) a.push(v.next()); return a; } return Object.keys(v).map(function(k){return v[k];}); } return []; },
            lit:function(v){ if(isList(v)) return v.toXMLString(); return esc(v===null||v===undefined?'':v); },
            // E4X "a += b": an XML or XMLList on the left gets b appended as elements (an empty new XMLList() included); anything else is ordinary +
            plus:function(a,b){ if(isList(a)&&isList(b)) return L(a.__items.concat(b.__items)); if(isList(a)&&(b===undefined||b===null)) return a; return a+b; },
            isList:isList
          };
        })();
        function XML(s){ return __X.fromTree(__util.XmlToTree(String(s))); }
        function XMLList(s){ return __X.fromTree(__util.XmlToTree('<list>' + String(s) + '</list>')).children(); }
        XML.ignoreWhitespace = true; XML.ignoreComments = true; XML.prettyPrinting = false; XML.prettyIndent = 2;
        function importPackage(){} function importClass(){}
        // ---- Java look-alikes used by Mirth scripts: Apache HttpClient, java.util collections, BufferedReader over a response ----
        var java = (function(){
          function List(){ this.a = []; if (arguments.length && Array.isArray(arguments[0])) this.a = arguments[0].slice(); }
          List.prototype.add = function(i, v){ if (arguments.length > 1) this.a.splice(i, 0, v); else this.a.push(i); return true; };
          List.prototype.addAll = function(o){ var s = (o && o.a) ? o.a : (Array.isArray(o) ? o : []); for (var i = 0; i < s.length; i++) this.a.push(s[i]); return true; };
          List.prototype.get = function(i){ return this.a[i]; }; List.prototype.set = function(i, v){ var o = this.a[i]; this.a[i] = v; return o; };
          List.prototype.size = function(){ return this.a.length; }; List.prototype.isEmpty = function(){ return this.a.length === 0; };
          List.prototype.contains = function(v){ return this.a.indexOf(v) >= 0; }; List.prototype.indexOf = function(v){ return this.a.indexOf(v); };
          List.prototype.remove = function(x){ if (typeof x === 'number') return this.a.splice(x, 1)[0]; var i = this.a.indexOf(x); if (i >= 0) { this.a.splice(i, 1); return true; } return false; };
          List.prototype.clear = function(){ this.a = []; }; List.prototype.toArray = function(){ return this.a.slice(); }; List.prototype.toString = function(){ return '[' + this.a.join(', ') + ']'; };
          List.prototype.iterator = function(){ var a = this.a, i = 0; return { hasNext:function(){ return i < a.length; }, next:function(){ return a[i++]; } }; };
          List.prototype.addFirst = function(v){ this.a.unshift(v); }; List.prototype.addLast = function(v){ this.a.push(v); }; List.prototype.getFirst = function(){ return this.a[0]; };
          List.prototype.getLast = function(){ return this.a[this.a.length - 1]; }; List.prototype.poll = function(){ return this.a.shift(); }; List.prototype.push = function(v){ this.a.unshift(v); }; List.prototype.pop = function(){ return this.a.shift(); };
          function Map_(){ this.m = {}; this.k = []; }
          Map_.prototype.put = function(k, v){ k = String(k); if (!(k in this.m)) this.k.push(k); var o = this.m[k]; this.m[k] = v; return o === undefined ? null : o; };
          Map_.prototype.get = function(k){ var v = this.m[String(k)]; return v === undefined ? null : v; }; Map_.prototype.containsKey = function(k){ return String(k) in this.m; };
          Map_.prototype.remove = function(k){ k = String(k); var v = this.m[k]; delete this.m[k]; this.k = this.k.filter(function(x){ return x !== k; }); return v === undefined ? null : v; };
          Map_.prototype.size = function(){ return this.k.length; }; Map_.prototype.isEmpty = function(){ return this.k.length === 0; };
          Map_.prototype.keySet = function(){ return new List(this.k); }; Map_.prototype.values = function(){ var m = this.m; return new List(this.k.map(function(k){ return m[k]; })); };
          Map_.prototype.entrySet = function(){ var m = this.m; return new List(this.k.map(function(k){ return { getKey:function(){ return k; }, getValue:function(){ return m[k]; } }; })); };
          function JDate(ms){ var d = (ms === undefined) ? new Date() : new Date(ms); d.getTime = Date.prototype.getTime; return d; }
          function Reader(src){ var text = (src && src.__text !== undefined) ? src.__text : String(src || ''); var lines = text.split(/\r?\n/); if (lines.length && lines[lines.length - 1] === '') lines.pop(); var i = 0;
            this.readLine = function(){ return i < lines.length ? lines[i++] : null; }; this.close = function(){}; this.ready = function(){ return i < lines.length; }; this.__text = text; }
          return { util: { ArrayList: List, LinkedList: List, Vector: List, HashMap: Map_, LinkedHashMap: Map_, TreeMap: Map_, Hashtable: Map_, Date: JDate },
                   lang: { String: function(s){ return String(s === undefined ? '' : s); }, StringBuilder: function(s){ var b = String(s === undefined ? '' : s); this.append = function(x){ b += String(x); return this; }; this.toString = function(){ return b; }; this.length = function(){ return b.length; }; }, Integer: { parseInt: function(s){ return parseInt(s, 10); } }, Double: { parseDouble: parseFloat }, System: { currentTimeMillis: function(){ return Date.now(); } } },
                   io: { BufferedReader: Reader, InputStreamReader: Reader, StringReader: Reader } };
        })();
        var ArrayList = java.util.ArrayList, LinkedList = java.util.LinkedList, HashMap = java.util.HashMap, BufferedReader = java.io.BufferedReader, InputStreamReader = java.io.InputStreamReader, StringBuilder = java.lang.StringBuilder;
        var __httpReq = function(method){ return function(url){ var h = []; var self = this; this.__m = method; this.__u = String(url); this.__h = h; this.__body = null; this.__ct = null;
            this.setHeader = function(n, v){ for (var i = h.length - 1; i >= 0; i--) if (h[i][0].toLowerCase() === String(n).toLowerCase()) h.splice(i, 1); h.push([String(n), String(v)]); };
            this.addHeader = function(n, v){ h.push([String(n), String(v)]); }; this.setEntity = function(e){ self.__body = e.__text; if (e.__ct) self.__ct = e.__ct; };
            this.getRequestLine = function(){ return method + ' ' + self.__u + ' HTTP/1.1'; }; this.getURI = function(){ return self.__u; }; this.getMethod = function(){ return method; }; this.releaseConnection = function(){}; this.abort = function(){}; }; };
        var HttpGet = __httpReq('GET'), HttpPost = __httpReq('POST'), HttpPut = __httpReq('PUT'), HttpDelete = __httpReq('DELETE'), HttpPatch = __httpReq('PATCH');
        function StringEntity(text, ct){ this.__text = String(text); this.__ct = (ct && typeof ct === 'object' && ct.__mime) ? ct.__mime : (typeof ct === 'string' && ct.indexOf('/') > 0 ? ct : null); this.setContentType = function(c){ this.__ct = String(c); }; this.getContentLength = function(){ return this.__text.length; }; }
        var ContentType = { create: function(m){ return { __mime: String(m) }; }, APPLICATION_JSON: { __mime: 'application/json' }, APPLICATION_XML: { __mime: 'application/xml' }, TEXT_PLAIN: { __mime: 'text/plain' } };
        function DefaultHttpClient(){ this.execute = function(req){ var r = __http.Send(req.__m, req.__u, JSON.stringify(req.__h), req.__body, req.__ct); var headers = JSON.parse(r.HeadersJson);
            var entity = { __text: String(r.Body), getContentLength: function(){ return String(r.Body).length; }, getContent: function(){ return __bodyStream(r); }, getContentType: function(){ var c = headers.filter(function(x){ return x[0].toLowerCase() === 'content-type'; })[0]; return { getValue: function(){ return c ? c[1] : ''; } }; } };
            return { getStatusLine: function(){ return { getStatusCode: function(){ return r.Status; }, getReasonPhrase: function(){ return r.Reason; }, toString: function(){ return 'HTTP/1.1 ' + r.Status + ' ' + r.Reason; } }; },
                     getEntity: function(){ return entity; }, getFirstHeader: function(n){ var x = headers.filter(function(h){ return h[0].toLowerCase() === String(n).toLowerCase(); })[0]; return x ? { getValue: function(){ return x[1]; }, getName: function(){ return x[0]; } } : null; },
                     getAllHeaders: function(){ return headers.map(function(x){ return { getName: function(){ return x[0]; }, getValue: function(){ return x[1]; } }; }); }, close: function(){}, toString: function(){ return 'HTTP/1.1 ' + r.Status + ' ' + r.Reason; } }; };
          this.getConnectionManager = function(){ return { shutdown: function(){} }; }; this.close = function(){}; }
        var HttpClients = { createDefault: function(){ return new DefaultHttpClient(); }, custom: function(){ return { build: function(){ return new DefaultHttpClient(); } }; } }, HttpClientBuilder = { create: function(){ return HttpClients.custom(); } };
        var EntityUtils = { toString: function(e){ return e ? String(e.__text) : null; }, consume: function(){} };
        // java.net.URL + HttpURLConnection, as Mirth code templates use them; the call goes through the same guarded HTTP service
        function __URLConn(u){ var h = [], body = null, method = 'GET', out = false, res = null, self = this;
          this.setDoOutput = function(b){ out = !!b; }; this.setDoInput = function(){}; this.setUseCaches = function(){}; this.setConnectTimeout = function(){}; this.setReadTimeout = function(){}; this.setInstanceFollowRedirects = function(){}; this.setAllowUserInteraction = function(){};
          this.setRequestMethod = function(m){ method = String(m).toUpperCase(); };
          this.setRequestProperty = function(n, v){ n = String(n); for (var i = h.length - 1; i >= 0; i--) if (h[i][0].toLowerCase() === n.toLowerCase()) h.splice(i, 1); h.push([n, String(v)]); };
          this.addRequestProperty = function(n, v){ h.push([String(n), String(v)]); };
          this.getRequestProperty = function(n){ var x = h.filter(function(p){ return p[0].toLowerCase() === String(n).toLowerCase(); })[0]; return x ? x[1] : null; };
          this.getOutputStream = function(){ out = true; return { __append: function(t){ body = (body === null ? '' : body) + t; }, write: function(t){ body = (body === null ? '' : body) + String(t); }, flush: function(){}, close: function(){} }; };
          function send(){ if (res) return res; var m = (method === 'GET' && out && body !== null) ? 'POST' : method; var ct = self.getRequestProperty('Content-Type'); res = __http.Send(m, String(u), JSON.stringify(h), body, ct); return res; }
          this.connect = function(){ send(); }; this.disconnect = function(){};
          this.getResponseCode = function(){ return send().Status; }; this.getResponseMessage = function(){ return send().Reason; };
          this.getInputStream = function(){ var r = send(); if (r.Status >= 400) throw new Error('Server returned HTTP response code: ' + r.Status + ' for URL: ' + u); return __bodyStream(r); };
          this.getErrorStream = function(){ var r = send(); return r.Status >= 400 ? __bodyStream(r) : null; };
          this.getHeaderField = function(n){ var hs = JSON.parse(send().HeadersJson); var x = hs.filter(function(p){ return p[0].toLowerCase() === String(n).toLowerCase(); })[0]; return x ? x[1] : null; };
          this.getContentType = function(){ return self.getHeaderField('Content-Type'); }; this.getURL = function(){ return { toString: function(){ return String(u); } }; };
        }
        java.net = { URL: function(u){ var s = String(u); this.openConnection = function(){ return new __URLConn(s); }; this.toString = function(){ return s; }; this.getHost = function(){ var m = /^[a-z]+:\/\/([^\/:?#]+)/i.exec(s); return m ? m[1] : ''; }; this.getPath = function(){ var m = /^[a-z]+:\/\/[^\/?#]+([^?#]*)/i.exec(s); return m ? m[1] : ''; }; this.getProtocol = function(){ return s.split(':')[0]; }; },
                     URLEncoder: { encode: function(s){ return encodeURIComponent(String(s)).replace(/%20/g, '+'); } }, URLDecoder: { decode: function(s){ return decodeURIComponent(String(s).replace(/\+/g, ' ')); } } };
        java.io.OutputStreamWriter = function(stream){ this.write = function(t){ stream.__append ? stream.__append(String(t)) : stream.write(String(t)); }; this.append = this.write; this.flush = function(){}; this.close = function(){}; };
        java.io.BufferedWriter = java.io.OutputStreamWriter; java.io.DataOutputStream = function(stream){ this.writeBytes = function(t){ stream.__append(String(t)); }; this.write = this.writeBytes; this.flush = function(){}; this.close = function(){}; };
        // java.text.SimpleDateFormat with the Java date patterns DateUtil already understands
        java.text = { SimpleDateFormat: function(p){ var pat = String(p); this.format = function(d){ var ms = (d && typeof d.getTime === 'function') ? d.getTime() : Number(d); return __util.FormatDate(pat, ms); }; this.parse = function(t){ return new Date(__util.ParseDate(pat, String(t))); }; this.toPattern = function(){ return pat; }; this.setTimeZone = function(){}; this.setLenient = function(){}; } };
        java.net.HttpURLConnection = __URLConn; __URLConn.HTTP_OK = 200; __URLConn.HTTP_CREATED = 201; __URLConn.HTTP_ACCEPTED = 202; __URLConn.HTTP_NO_CONTENT = 204; __URLConn.HTTP_BAD_REQUEST = 400; __URLConn.HTTP_UNAUTHORIZED = 401; __URLConn.HTTP_NOT_FOUND = 404; __URLConn.HTTP_INTERNAL_ERROR = 500;
        java.net.HttpsURLConnection = __URLConn;
        // Java strings and bytes: new java.lang.String(x), s.getBytes('UTF-8'), Base64 (text in, text out; NexBridge scripts work on text)
        var __bytes = function(t){ return { __bytes: t, length: t.length, toString: function(){ return t; } }; };
        java.lang.String = function(s){ var v = (s !== null && s !== undefined && s.__bytes !== undefined) ? s.__bytes : String(s === undefined ? '' : s); return new.target ? new String(v) : v; };
        if (!String.prototype.getBytes) Object.defineProperty(String.prototype, 'getBytes', { value: function(){ return __bytes(String(this)); }, enumerable: false, configurable: true, writable: true });
        java.util.Base64 = { getEncoder: function(){ return { encodeToString: function(b){ return __util.Base64Encode(b && b.__bytes !== undefined ? b.__bytes : String(b)); }, encode: function(b){ return __bytes(__util.Base64Encode(b && b.__bytes !== undefined ? b.__bytes : String(b))); } }; },
                             getDecoder: function(){ return { decode: function(s){ return __bytes(__util.Base64Decode(s && s.__bytes !== undefined ? s.__bytes : String(s))); } }; } };
        java.util.Base64.getMimeEncoder = java.util.Base64.getEncoder; java.util.Base64.getMimeDecoder = java.util.Base64.getDecoder;
        // Runtime.exec: only "mkdir [-p] <folder>" (common in Mirth deploy scripts) is done, as a folder in the tenant's data area; other commands are refused
        java.lang.Runtime = { getRuntime: function(){ return {
            exec: function(cmd){ var c = Array.isArray(cmd) ? cmd.join(' ') : String(cmd); var m = /^\s*mkdir(\s+-p)?\s+(.+?)\s*$/.exec(c);
              if (!m) throw new Error('NexBridge does not run operating-system commands from scripts. Use a destination (File, SFTP) or FileUtil instead of: ' + c.split(' ')[0]);
              __file.MakeDirs(m[2].replace(/^["']|["']$/g, '')); var none = { __text: '', read: function(){ return -1; }, close: function(){} };
              return { waitFor: function(){ return 0; }, exitValue: function(){ return 0; }, getInputStream: function(){ return none; }, getErrorStream: function(){ return none; }, getOutputStream: function(){ return { write: function(){}, close: function(){} }; }, destroy: function(){} }; },
            availableProcessors: function(){ return 4; }, freeMemory: function(){ return 0; }, totalMemory: function(){ return 0; }, maxMemory: function(){ return 0; } }; } };
        // ---- bytes, streams and files (java.io), kept inside the tenant's data folder like FileUtil ----
        var __B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
        // an HTTP answer as a stream: text for readers, bytes (decoded on first read) for byte copies
        function __bodyStream(r){ var arr = null, i = 0; var get = function(){ if (arr === null) arr = __b64ToArr(r.BodyBase64 || ''); return arr; };
          return { __text: String(r.Body), read: function(buf, off, len){ var a = get(); if (buf === undefined) return i < a.length ? a[i++] : -1; off = off || 0; len = len === undefined ? buf.length - off : len; if (i >= a.length) return -1; var n = 0; while (n < len && i < a.length) { buf[off + n] = a[i++]; n++; } return n; }, available: function(){ return get().length - i; }, readAllBytes: function(){ var a = get().slice(i); i = get().length; return a; }, close: function(){} }; }
        function __b64ToArr(s){ s = String(s).replace(/[^A-Za-z0-9+\/]/g, ''); var out = [], buf = 0, bits = 0; for (var i = 0; i < s.length; i++) { buf = (buf << 6) | __B64.indexOf(s.charAt(i)); bits += 6; if (bits >= 8) { bits -= 8; out.push((buf >> bits) & 255); } } return out; }
        function __arrToB64(a){ var s = '', i; for (i = 0; i + 2 < a.length; i += 3) { var n = (a[i] << 16) | (a[i+1] << 8) | a[i+2]; s += __B64[(n >> 18) & 63] + __B64[(n >> 12) & 63] + __B64[(n >> 6) & 63] + __B64[n & 63]; }
          if (a.length - i === 1) { var m = a[i] << 16; s += __B64[(m >> 18) & 63] + __B64[(m >> 12) & 63] + '=='; } else if (a.length - i === 2) { var p = (a[i] << 16) | (a[i+1] << 8); s += __B64[(p >> 18) & 63] + __B64[(p >> 12) & 63] + __B64[(p >> 6) & 63] + '='; } return s; }
        function __utf8(t){ var o = []; t = String(t); for (var i = 0; i < t.length; i++) { var c = t.charCodeAt(i); if (c >= 0xD800 && c < 0xDC00 && i + 1 < t.length) { c = 0x10000 + ((c - 0xD800) << 10) + (t.charCodeAt(++i) - 0xDC00); }
          if (c < 128) o.push(c); else if (c < 2048) o.push(192 | (c >> 6), 128 | (c & 63)); else if (c < 65536) o.push(224 | (c >> 12), 128 | ((c >> 6) & 63), 128 | (c & 63)); else o.push(240 | (c >> 18), 128 | ((c >> 12) & 63), 128 | ((c >> 6) & 63), 128 | (c & 63)); } return o; }
        // any "bytes" value (Base64 bytes from FileUtil.readBytes or a stream, text, a byte array) as an array of numbers
        function __toArr(x){ if (x === null || x === undefined) return []; if (Array.isArray(x)) return x.map(function(b){ return b & 255; }); if (x.__b64 !== undefined) return __b64ToArr(x.__b64); if (x.__bytes !== undefined) return __utf8(x.__bytes); return __utf8(String(x)); }
        function __inStream(arr){ var i = 0; return { __arr: arr, read: function(buf, off, len){ if (buf === undefined) return i < arr.length ? arr[i++] : -1; off = off || 0; len = len === undefined ? buf.length - off : len; if (i >= arr.length) return -1; var n = 0; while (n < len && i < arr.length) { buf[off + n] = arr[i++]; n++; } return n; },
          available: function(){ return arr.length - i; }, readAllBytes: function(){ var r = arr.slice(i); i = arr.length; return r; }, skip: function(n){ i = Math.min(arr.length, i + n); return n; }, close: function(){}, __text: null }; }
        java.io.File = function(a, b){ var p = (b === undefined) ? String(a && a.getPath ? a.getPath() : a) : String(a && a.getPath ? a.getPath() : a).replace(/[\/\\]+$/, '') + '/' + String(b); var self = this;
          this.getPath = function(){ return p; }; this.getAbsolutePath = this.getPath; this.getCanonicalPath = this.getPath; this.toString = this.getPath;
          this.getName = function(){ return p.replace(/[\/\\]+$/, '').split(/[\/\\]/).pop(); }; this.getParent = function(){ var i = Math.max(p.lastIndexOf('/'), p.lastIndexOf('\\')); return i > 0 ? p.substring(0, i) : null; };
          this.getParentFile = function(){ var q = self.getParent(); return q === null ? null : new java.io.File(q); };
          this.exists = function(){ return __file.IsFile(p) || __file.IsDirectory(p); }; this.isFile = function(){ return __file.IsFile(p); }; this.isDirectory = function(){ return __file.IsDirectory(p); };
          this.mkdirs = function(){ return __file.MakeDirs(p); }; this.mkdir = this.mkdirs; this.delete = function(){ return __file.DeleteAny(p); }; this.length = function(){ return __file.Size(p); }; this.lastModified = function(){ return __file.LastModified(p); };
          this.createNewFile = function(){ if (__file.IsFile(p)) return false; __file.Write(p, false, ''); return true; }; this.renameTo = function(f){ return __file.Rename(p, String(f.getPath ? f.getPath() : f)); };
          this.list = function(){ return JSON.parse(__file.List(p)).map(function(x){ return x.split('/').pop(); }); }; this.listFiles = function(){ return JSON.parse(__file.List(p)).map(function(x){ return new java.io.File(x); }); };
          this.canRead = this.exists; this.canWrite = function(){ return true; }; };
        java.io.FileOutputStream = function(f, append){ var p = String(f && f.getPath ? f.getPath() : f), arr = [], wb = null, closed = false;
          this.write = function(x, off, len){ if (typeof x === 'number') { arr.push(x & 255); return; } var a = __toArr(x); if (off !== undefined) a = a.slice(off, off + (len === undefined ? a.length : len)); for (var i = 0; i < a.length; i++) arr.push(a[i]); };
          this.__workbook = function(json){ wb = json; }; this.flush = function(){};
          this.close = function(){ if (closed) return; closed = true; if (wb !== null) __file.WriteWorkbook(p, wb); else __file.WriteBase64(p, !!append, __arrToB64(arr)); }; this.getChannel = function(){ return { close: function(){} }; }; };
        java.io.BufferedOutputStream = function(out){ this.write = function(x, o, l){ out.write(x, o, l); }; this.flush = function(){ if (out.flush) out.flush(); }; this.close = function(){ out.close(); }; this.__workbook = function(j){ out.__workbook(j); }; };
        java.io.FileInputStream = function(f){ var p = String(f && f.getPath ? f.getPath() : f); var s = __inStream(__b64ToArr(__file.ReadBase64(p))); s.__text = null; return s; };
        java.io.BufferedInputStream = function(inp){ return inp; };
        java.io.ByteArrayOutputStream = function(){ var arr = []; this.write = function(x, off, len){ if (typeof x === 'number') { arr.push(x & 255); return; } var a = __toArr(x); if (off !== undefined) a = a.slice(off, off + (len === undefined ? a.length : len)); for (var i = 0; i < a.length; i++) arr.push(a[i]); };
          this.toByteArray = function(){ return { __b64: __arrToB64(arr), length: arr.length, toString: function(){ return __util.Base64Decode(__arrToB64(arr)); } }; }; this.toString = function(){ return __util.Base64Decode(__arrToB64(arr)); }; this.size = function(){ return arr.length; }; this.close = function(){}; this.flush = function(){}; this.reset = function(){ arr = []; }; };
        java.io.ByteArrayInputStream = function(b){ return __inStream(__toArr(b)); };
        java.io.FileWriter = function(f, append){ var p = String(f && f.getPath ? f.getPath() : f), buf = ''; this.write = function(t){ buf += String(t); }; this.append = function(t){ buf += String(t); return this; }; this.flush = function(){}; this.close = function(){ __file.Write(p, !!append, buf); buf = ''; append = true; }; };
        java.io.PrintWriter = java.io.FileWriter;
        java.io.FileReader = function(f){ var p = String(f && f.getPath ? f.getPath() : f); return { __text: __file.Read(p), close: function(){} }; };
        // ---- Apache POI (HSSF/XSSF): cells, rows and sheets are collected and written as an .xlsx file ----
        var __poiConst = new Proxy({}, { get: function(t, k){ if (typeof k !== 'string') return undefined; return { getIndex: function(){ return 0; }, index: 0, getCode: function(){ return 0; }, name: function(){ return k; }, toString: function(){ return k; } }; } });
        function __Workbook(){ var sheets = [], self = this;
          this.createSheet = function(name){ var rows = []; var sh = { name: name === undefined ? 'Sheet' + (sheets.length + 1) : String(name), rows: rows };
            var sheet = { createRow: function(i){ var cells = []; rows[i] = cells; return { createCell: function(j){ return { __set: function(v){ cells[j] = v; }, setCellValue: function(v){ cells[j] = (v === null || v === undefined) ? null : (typeof v === 'number' || typeof v === 'boolean') ? v : (v instanceof Date ? v.toISOString().substring(0, 10) : String(v)); },
                  setCellStyle: function(){}, setCellType: function(){}, getStringCellValue: function(){ return cells[j] === undefined || cells[j] === null ? '' : String(cells[j]); }, getNumericCellValue: function(){ return Number(cells[j]) || 0; }, setCellFormula: function(f){ cells[j] = '=' + String(f); } }; },
                getCell: function(j){ return this.createCell(j); }, setHeight: function(){}, setHeightInPoints: function(){}, getRowNum: function(){ return i; } }; },
              getRow: function(i){ return rows[i] ? this.createRow(i) : null; }, setColumnWidth: function(){}, autoSizeColumn: function(){}, createFreezePane: function(){}, addMergedRegion: function(){}, setDefaultColumnWidth: function(){}, getSheetName: function(){ return sh.name; }, getLastRowNum: function(){ return Math.max(0, rows.length - 1); } };
            sheets.push(sh); return sheet; };
          this.createCellStyle = function(){ return new Proxy({}, { get: function(){ return function(){}; } }); };
          this.createFont = function(){ return new Proxy({}, { get: function(){ return function(){}; } }); };
          this.createDataFormat = function(){ return { getFormat: function(){ return 0; } }; }; this.getCreationHelper = function(){ return { createDataFormat: function(){ return { getFormat: function(){ return 0; } }; } }; };
          this.getNumberOfSheets = function(){ return sheets.length; };
          this.write = function(out){ var data = sheets.map(function(s){ var r = []; for (var i = 0; i < s.rows.length; i++) { var c = s.rows[i] || []; var row = []; for (var j = 0; j < c.length; j++) row.push(c[j] === undefined ? null : c[j]); r.push(row); } return { name: s.name, rows: r }; });
            if (!out || typeof out.__workbook !== 'function') throw new Error('Write the workbook to a FileOutputStream.'); out.__workbook(JSON.stringify(data)); };
          this.close = function(){}; }
        var __poi = { hssf: { usermodel: { HSSFWorkbook: __Workbook, HSSFFont: __poiConst, HSSFCellStyle: __poiConst } }, xssf: { usermodel: { XSSFWorkbook: __Workbook } },
                      ss: { usermodel: { IndexedColors: __poiConst, CellStyle: __poiConst, Font: __poiConst, HorizontalAlignment: __poiConst, VerticalAlignment: __poiConst, BorderStyle: __poiConst, FillPatternType: __poiConst, CellType: __poiConst, Workbook: __Workbook }, util: { CellRangeAddress: function(){} } } };
        // ---- commons-codec Base64 and HTTP form posts (BasicNameValuePair / UrlEncodedFormEntity) ----
        var __commonsB64 = { encodeBase64String: function(b){ return b && b.__b64 !== undefined ? String(b.__b64) : __arrToB64(__toArr(b)); }, encodeBase64: function(b){ var s = b && b.__b64 !== undefined ? String(b.__b64) : __arrToB64(__toArr(b)); return { __b64: __util.Base64Encode(s), toString: function(){ return s; } }; },
                             decodeBase64: function(s){ var t = String(s && s.__b64 !== undefined ? __util.Base64Decode(s.__b64) : s); return { __b64: t.replace(/\s+/g, ''), toString: function(){ return __util.Base64Decode(t.replace(/\s+/g, '')); } }; } };
        function BasicNameValuePair(n, v){ this.getName = function(){ return String(n); }; this.getValue = function(){ return v === null || v === undefined ? '' : String(v); }; }
        function UrlEncodedFormEntity(list){ var a = (list && list.a) ? list.a : (Array.isArray(list) ? list : []); this.__text = a.map(function(p){ return encodeURIComponent(p.getName()).replace(/%20/g, '+') + '=' + encodeURIComponent(p.getValue()).replace(/%20/g, '+'); }).join('&'); this.__ct = 'application/x-www-form-urlencoded'; this.getContentLength = function(){ return this.__text.length; }; }
        var File = java.io.File, FileOutputStream = java.io.FileOutputStream, FileInputStream = java.io.FileInputStream, BufferedOutputStream = java.io.BufferedOutputStream, BufferedInputStream = java.io.BufferedInputStream,
            FileWriter = java.io.FileWriter, FileReader = java.io.FileReader, ByteArrayOutputStream = java.io.ByteArrayOutputStream, ByteArrayInputStream = java.io.ByteArrayInputStream, PrintWriter = java.io.PrintWriter,
            HSSFWorkbook = __Workbook, XSSFWorkbook = __Workbook, IndexedColors = __poiConst, CellStyle = __poiConst, HorizontalAlignment = __poiConst, BorderStyle = __poiConst, FillPatternType = __poiConst;
        // ---- Mirth SMTPConnectionFactory (server mail settings) and HTTPUtil ----
        var SMTPConnectionFactory = { createSMTPConnection: function(){ return { send: function(to, cc, from, subject, body){ __mail.Send(String(to || ''), String(cc || ''), String(subject || ''), String(body || '')); } }; } };
        var HTTPUtil = { parseHeaders: function(s){ var m = new java.util.HashMap(); String(s || '').split(/\r?\n/).forEach(function(l){ var i = l.indexOf(':'); if (i > 0) m.put(l.substring(0, i).trim(), l.substring(i + 1).trim()); }); return m; },
                         httpBodyToXml: function(body, ct){ var c = String(ct || ''); if (/xml/i.test(c)) return String(body); return '<RawData>' + String(body).replace(/&/g, '&amp;').replace(/</g, '&lt;') + '</RawData>'; } };
        var URL = java.net.URL, OutputStreamWriter = java.io.OutputStreamWriter, SimpleDateFormat = java.text.SimpleDateFormat;
        // E4X Namespace / QName objects (addNamespace accepts them; NexBridge XML keeps names as written)
        function Namespace(p, u){ if (arguments.length < 2) { u = p; p = ''; } this.prefix = p === undefined ? '' : String(p); this.uri = u === undefined ? '' : String(u); this.toString = function(){ return this.uri; }; }
        function QName(ns, local){ if (arguments.length < 2) { local = ns; ns = null; } this.localName = String(local); this.uri = ns && ns.uri !== undefined ? ns.uri : (ns === null || ns === undefined ? '' : String(ns)); this.toString = function(){ return this.localName; }; }
        // Mirth RawMessage for router.routeMessage(channel, new RawMessage(text, destinationIds, sourceMap)); the text is routed
        function RawMessage(text, ids, map){ var t = (text !== null && typeof text === 'object' && typeof text.toXMLString === 'function') ? text.toXMLString() : String(text);
          this.getRawData = function(){ return t; }; this.getDestinationMetaDataIds = function(){ return ids || null; }; this.getSourceMap = function(){ return map || null; }; this.toString = function(){ return t; }; }
        // Mirth SerializerFactory: getSerializer('HL7V2').toXML(text) gives the XML form, fromXML(xml) gives the message text back
        var SerializerFactory = { getSerializer: function(type){ var t = String(type === undefined || type === null ? 'XML' : type);
            return { toXML: function(s){ return __util.ToXmlString(String(s), t); }, fromXML: function(x){ var s = (x !== null && typeof x === 'object' && typeof x.toXMLString === 'function') ? x.toXMLString() : String(x); return __util.FromXmlString(s, t); } }; } };
        SerializerFactory.getHL7Serializer = function(){ return SerializerFactory.getSerializer('HL7V2'); };
        // Mirth ResponseFactory and Status (what a destination or source reports back)
        var Status = { SENT: 'SENT', ERROR: 'ERROR', QUEUED: 'QUEUED', FILTERED: 'FILTERED', PENDING: 'PENDING', RECEIVED: 'RECEIVED', TRANSFORMED: 'TRANSFORMED' };
        var ResponseFactory = (function(){ function R(st, m, e){ return { getStatus: function(){ return st; }, getMessage: function(){ return m === undefined || m === null ? '' : String(m); }, getError: function(){ return e || ''; }, getStatusMessage: function(){ return e || ''; }, setMessage: function(x){ m = x; }, toString: function(){ return m === undefined || m === null ? '' : String(m); } }; }
          return { getSentResponse: function(m){ return R('SENT', m); }, getErrorResponse: function(m){ return R('ERROR', m, m); }, getQueuedResponse: function(m){ return R('QUEUED', m); }, getFilteredResponse: function(m){ return R('FILTERED', m); }, getResponse: function(st, m){ return R(String(st), m); } }; })();
        // Java strings have length(); scripts rewritten from s.length() call this, which works for strings, arrays, lists and XML lists
        if (!Object.prototype.__len) Object.defineProperty(Object.prototype, '__len', { value: function(){ return typeof this.length === 'function' ? this.length() : (this.length !== undefined ? this.length : (typeof this.size === 'function' ? this.size() : 0)); }, enumerable: false, configurable: true, writable: true });
        var Packages = { java: java, org: { apache: { http: { client: { methods: { HttpGet: HttpGet, HttpPost: HttpPost, HttpPut: HttpPut, HttpDelete: HttpDelete }, entity: {} }, impl: { client: { DefaultHttpClient: DefaultHttpClient, HttpClients: HttpClients } }, util: { EntityUtils: EntityUtils }, entity: { StringEntity: StringEntity, ContentType: ContentType }, message: { BasicNameValuePair: BasicNameValuePair } }, poi: __poi, commons: { codec: { binary: { Base64: __commonsB64 } } } } } };
        Packages.org.apache.http.client.entity.UrlEncodedFormEntity = UrlEncodedFormEntity; var org = Packages.org;
        var __mapOf = function(o){ return { get:function(k){ return o.hasOwnProperty(k)?o[k]:null; }, put:function(k,v){ o[k]=v; }, containsKey:function(k){ return o.hasOwnProperty(k); }, remove:function(k){ delete o[k]; } }; };
        var connectorMap = __mapOf({}); var responseMap = __mapOf({});
        // Mirth's connectorMessage: the message this connector received (raw = encoded here, as the transformer's input)
        var connectorMessage = (function(){ var raw = function(){ return typeof __inRaw === 'undefined' || __inRaw === null ? '' : String(__inRaw); }; var content = function(){ return { getContent: raw, toString: raw }; };
          return { getRawData: raw, getEncodedData: raw, getProcessedRawData: raw, getRaw: content, getEncoded: content, getChannelMap: function(){ return channelMap; }, getSourceMap: function(){ return sourceMap; }, getResponseMap: function(){ return responseMap; }, getConnectorMap: function(){ return connectorMap; } }; })();
        var globalChannelMap = { get:function(k){ return __gm.Get('gc:'+k); }, put:function(k,v){ __gm.Put('gc:'+k,v); }, containsKey:function(k){ return __gm.Contains('gc:'+k); } };
        var configurationMap = { get:function(k){ return __cfgm.Get(String(k)); }, containsKey:function(k){ return __cfgm.Contains(String(k)); } };
        // Mirth estates often load a properties file into globalMap 'props' in a deploy script; here it reads the Configuration page
        (function(){ var g = globalMap.get; globalMap.get = function(k){ var v = g(k); if ((v === null || v === undefined) && k === 'props') return { getProperty:function(n, d){ var x = configurationMap.get(n); return (x === null || x === undefined) ? (d === undefined ? null : d) : x; }, containsKey:function(n){ return configurationMap.containsKey(n); } }; return v; }; })();
        function __rs(rs){ return { next:function(){ return rs.Next(); }, beforeFirst:function(){ rs.BeforeFirst(); }, first:function(){ return rs.First(); }, size:function(){ return rs.Size(); },
          getString:function(c){ var v = rs.GetString(c); return v === null ? null : String(v); }, getInt:function(c){ return Math.trunc(rs.GetNumber(c)); }, getLong:function(c){ return Math.trunc(rs.GetNumber(c)); },
          getDouble:function(c){ return rs.GetNumber(c); }, getFloat:function(c){ return rs.GetNumber(c); }, getBigDecimal:function(c){ return rs.GetNumber(c); }, getBoolean:function(c){ return rs.GetBoolean(c); },
          getObject:function(c){ return rs.GetString(c); }, wasNull:function(c){ return rs.WasNull(c); }, close:function(){}, getMetaData:function(){ var cols = rs.Columns(); return { getColumnCount:function(){ return cols.length; }, getColumnName:function(i){ return cols[i-1]; }, getColumnLabel:function(i){ return cols[i-1]; } }; } }; }
        function __args(a){ if (a === null || a === undefined) return null; if (Array.isArray(a)) return a.map(function(x){ return x === null || x === undefined ? null : String(x); }); if (typeof a.size === 'function') { var o = []; for (var i = 0; i < a.size(); i++) o.push(String(a.get(i))); return o; } return null; }
        var DatabaseConnectionFactory = { createDatabaseConnection:function(driver, url, user, pass){ var c = __db.Open(String(driver||''), String(url), String(user||''), String(pass||''));
          return { executeCachedQuery:function(sql, a){ return __rs(c.Query(String(sql), __args(a))); }, executeUpdate:function(sql, a){ return c.Update(String(sql), __args(a)); }, close:function(){ c.Close(); }, getConnection:function(){ throw new Error('getConnection() gives a Java connection and is not supported. Use executeCachedQuery or executeUpdate.'); } }; } };
        var FileUtil = { read:function(p){ return __file.Read(String(p)); }, readBytes:function(p){ var b = __file.ReadBase64(String(p)); var o = new String(b); o.__b64 = b; return o; }, write:function(p, append, data){ __file.Write(String(p), !!append, String(data)); }, exists:function(p){ return __file.Exists(String(p)); }, deleteFile:function(p){ __file.Delete(String(p)); }, encode:function(s){ return Base64.encode(String(s)); }, decode:function(s){ return Base64.decode(String(s)); } };
        var $gc = function(k,v){ if (arguments.length > 1) { globalChannelMap.put(k,v); return; } return globalChannelMap.get(k); };
        var $co = function(k,v){ if (arguments.length > 1) { connectorMap.put(k,v); return; } return connectorMap.get(k); };
        var $r = function(k,v){ if (arguments.length > 1) { responseMap.put(k,v); return; } return responseMap.get(k); };
        var $cfg = function(k){ return configurationMap.get(k); };
        var $ = function(k){ var m=[responseMap,connectorMap,channelMap,sourceMap,globalChannelMap,globalMap,configurationMap]; for(var i=0;i<m.length;i++){ if(m[i].containsKey(k)) return m[i].get(k); } return ''; };
        var router = { routeMessage:function(name,m){ if(!__route) throw new Error('Routing to other channels is not available here.'); __route(String(name), (m!==null&&typeof m==='object'&&m.__items!==undefined)?m.toXMLString():String(m)); return { getStatus:function(){ return 'SENT'; }, getMessage:function(){ return ''; }, status:'SENT' }; }, routeMessageByChannelId:function(){ throw new Error('router.routeMessageByChannelId is not supported. Use router.routeMessage with the channel name.'); } };
        var UUIDGenerator = { getUUID:function(){ return uuid(); } };
        var DateUtil = {
          now:function(f){ return __util.Now(f); },
          getCurrentDate:function(p){ return __util.CurrentDate(String(p)); },
          formatDate:function(p,d){ return __util.FormatDate(String(p), (d instanceof Date)?d.getTime():Number(d)); },
          convertDate:function(i,o,s){ return __util.ConvertDate(String(i),String(o),String(s)); },
          getDate:function(p,s){ return new Date(__util.ParseDate(String(p),String(s))); },
          getTimeZone:function(){ return 'UTC'; }
        };
        String.prototype.equals = function(o){ return this.toString() === String(o); };
        String.prototype.equalsIgnoreCase = function(o){ return this.toLowerCase() === String(o).toLowerCase(); };
        String.prototype.contains = function(o){ return this.indexOf(String(o)) >= 0; };
        String.prototype.isEmpty = function(){ return this.length === 0; };
        String.prototype.matches = function(re){ return new RegExp('^(?:' + re + ')$').test(this); };
        (function(){ var native = String.prototype.replaceAll; String.prototype.replaceAll = function(re, r){ return (re instanceof RegExp || !native) ? this.replace(re instanceof RegExp ? re : new RegExp(re, 'g'), r) : this.replace(new RegExp(String(re), 'g'), r); }; })();
        """;

    // ------------------------------------------------------------------ source rewriting

    /// <summary>Rewrites Mirth/SpiderMonkey-only syntax so the script parses as ordinary JavaScript.</summary>
    public static string Rewrite(string code)
    {
        if (CountOr(code) > 32) code = BalanceOr(code);
        var s = Regex.Replace(TranslateLiterals(code), @"default\s+xml\s+namespace\s*=\s*[^;\n]*;?", "");
        s = Regex.Replace(s, @"\.@([A-Za-z_][\w\-]*)", "['@$1']");
        s = Regex.Replace(s, @"\.\.([A-Za-z_][\w\-]*)", ".descendants('$1')");
        // Java/E4X length() (on strings, XML lists, StringBuilder) becomes a call that works on any of them
        s = Regex.Replace(s, @"\.length\s*\(\s*\)", ".__len()");
        s = RewritePlusAssign(s);
        s = RewriteForEach(s);
        return s;
    }

    private static readonly Regex PlusAssign = new(@"(?m)(?:^|(?<=[;{}]))(?<ind>[ \t]*)(?<lhs>(?<![\w$.\]])[A-Za-z_$][\w$]*(?:\s*\[[^\]\n]+\]|\.[A-Za-z_$][\w$]*)*)\s*\+=\s*(?<rhs>[^\n;]+?)\s*;(?<tail>)", RegexOptions.Compiled);

    /// <summary>
    /// E4X list building: "group += element;" appends elements to an XMLList. A whole-line "a += b;" becomes "a = __X.plus(a, b);",
    /// which is ordinary + for numbers and text. Lines whose right side has quotes, brackets or ; that do not pair up are left alone.
    /// </summary>
    private static string RewritePlusAssign(string s) => PlusAssign.Replace(s, m =>
    {
        var rhs = m.Groups["rhs"].Value;
        var noStr = Regex.Replace(rhs, @"'(?:[^'\\]|\\.)*'|""(?:[^""\\]|\\.)*""", "0");
        if (noStr.Contains('\'') || noStr.Contains('"') || noStr.Contains('`') || noStr.Contains(';') || noStr.Contains("//") || noStr.Contains("/*")
            || noStr.Count(c => c == '(') != noStr.Count(c => c == ')') || noStr.Count(c => c == '[') != noStr.Count(c => c == ']')
            || noStr.Count(c => c == '{') != noStr.Count(c => c == '}')) return m.Value;
        var lhs = m.Groups["lhs"].Value;
        return $"{m.Groups["ind"].Value}{lhs} = __X.plus({lhs}, ({rhs}));{m.Groups["tail"].Value}";
    });

    private static int CountOr(string s)
    {
        var n = 0;
        foreach (var op in new[] { "||", "&&" }) for (var i = s.IndexOf(op, StringComparison.Ordinal); i >= 0; i = s.IndexOf(op, i + 2, StringComparison.Ordinal)) n++;
        return n;
    }

    /// <summary>
    /// Very long a || b || c ... chains inside parentheses (Mirth filters listing many partner ids) exceed the parser's nesting limit.
    /// They are regrouped as (a || ... ) || ( ... ) in chunks, which gives the same result. Chains with ?, =, ',' or ';' at the same level are left alone.
    /// </summary>
    public static string BalanceOr(string s)
    {
        var i = 0;
        return Walk(s, ref i, '\0');

        static string Walk(string s, ref int i, char close)
        {
            var parts = new List<string>(); var seps = new List<string>(); var cur = new StringBuilder(); var unsafeLevel = false;
            while (i < s.Length)
            {
                var c = s[i];
                if (c == close) break;
                var next = i + 1 < s.Length ? s[i + 1] : '\0';
                if (c is '"' or '\'' or '`')
                {
                    var j = i + 1;
                    while (j < s.Length && s[j] != c) { if (s[j] == '\\') j++; j++; }
                    j = Math.Min(j + 1, s.Length); cur.Append(s, i, j - i); i = j; continue;
                }
                if (c == '/' && next == '/') { var j = s.IndexOf('\n', i); if (j < 0) j = s.Length; cur.Append(s, i, j - i); i = j; continue; }
                if (c == '/' && next == '*') { var j = s.IndexOf("*/", i + 2, StringComparison.Ordinal); j = j < 0 ? s.Length : j + 2; cur.Append(s, i, j - i); i = j; continue; }
                if (c is '(' or '[' or '{')
                {
                    var cl = c == '(' ? ')' : c == '[' ? ']' : '}';
                    i++;
                    var inner = Walk(s, ref i, cl);
                    cur.Append(c).Append(inner);
                    if (i < s.Length) { cur.Append(s[i]); i++; }
                    continue;
                }
                if ((c == '|' && next == '|') || (c == '&' && next == '&')) { parts.Add(cur.ToString()); seps.Add(c == '|' ? "||" : "&&"); cur.Clear(); i += 2; continue; }
                if (c is '?' or ',' or ';') unsafeLevel = true;
                if (c == '=' && next != '=' && next != '>' && (i == 0 || s[i - 1] is not ('=' or '!' or '<' or '>'))) unsafeLevel = true;
                cur.Append(c); i++;
            }
            parts.Add(cur.ToString());
            // only a chain of one operator (all || or all &&) is regrouped; a mix keeps its precedence untouched
            var same = seps.Count > 0 && seps.All(x => x == seps[0]);
            if (parts.Count <= 32 || !same || unsafeLevel || close != ')' || parts.Any(p => p.Trim().Length == 0))
            {
                var sb = new StringBuilder(parts[0]);
                for (var k = 0; k < seps.Count; k++) sb.Append(seps[k]).Append(parts[k + 1]);
                return sb.ToString();
            }
            var op = seps[0];
            var groups = new List<string>();
            for (var k = 0; k < parts.Count; k += 16) groups.Add("(" + string.Join(op, parts.Skip(k).Take(16)) + ")");
            return string.Join($" {op} ", groups);
        }
    }

    private static readonly Regex ForEach = new(@"for\s+each\s*\(\s*(var\s+|let\s+)?([A-Za-z_$][\w$]*)\s+in\s+", RegexOptions.Compiled);

    private static string RewriteForEach(string s)
    {
        while (true)
        {
            var m = ForEach.Match(s);
            if (!m.Success) return s;
            // find the ")" that closes the for header
            var depth = 1; var i = m.Index + m.Length; char quote = '\0';
            for (; i < s.Length && depth > 0; i++)
            {
                var ch = s[i];
                if (quote != '\0') { if (ch == '\\') i++; else if (ch == quote) quote = '\0'; continue; }
                if (ch is '"' or '\'') quote = ch;
                else if (ch == '(') depth++;
                else if (ch == ')') depth--;
            }
            if (depth != 0) return s;       // unbalanced; the syntax check will report it
            var close = i - 1;
            var expr = s[(m.Index + m.Length)..close];
            var header = $"for ({m.Groups[1].Value}{m.Groups[2].Value} of __X.each({expr}))";
            s = s[..m.Index] + header + s[(close + 1)..];
        }
    }

    // ------------------------------------------------------------------ XML literals

    /// <summary>Turns E4X literals such as &lt;item id="{n}"&gt;{name}&lt;/item&gt; into XML(...) calls.</summary>
    public static string TranslateLiterals(string s)
    {
        var sb = new StringBuilder();
        var i = 0; var lastSig = '\0'; var lastWord = "";
        while (i < s.Length)
        {
            var ch = s[i];
            if (ch is '"' or '\'')
            {
                var j = i + 1;
                while (j < s.Length && s[j] != ch) { if (s[j] == '\\') j++; j++; }
                j = Math.Min(j + 1, s.Length);
                sb.Append(s, i, j - i); i = j; lastSig = ch; lastWord = ""; continue;
            }
            if (ch == '/' && i + 1 < s.Length && s[i + 1] == '/') { var j = s.IndexOf('\n', i); if (j < 0) j = s.Length; sb.Append(s, i, j - i); i = j; continue; }
            if (ch == '/' && i + 1 < s.Length && s[i + 1] == '*') { var j = s.IndexOf("*/", i + 2, StringComparison.Ordinal); j = j < 0 ? s.Length : j + 2; sb.Append(s, i, j - i); i = j; continue; }
            // a regular expression literal (/[^'"]/g): copied as it is, so quotes inside it do not start a string
            if (ch == '/' && (lastSig is '(' or ',' or '=' or ':' or '[' or '!' or '&' or '|' or '?' or '{' or '}' or ';' or '\0' or '+' or '-' or '*' or '%' or '<' or '>' or '~' or '^' || lastWord is "return" or "typeof" or "case" or "in"))
            {
                var j = i + 1; var inClass = false; var ok = false;
                for (; j < s.Length && s[j] != '\n'; j++)
                {
                    if (s[j] == '\\') { j++; continue; }
                    if (s[j] == '[') inClass = true;
                    else if (s[j] == ']') inClass = false;
                    else if (s[j] == '/' && !inClass) { ok = true; break; }
                }
                if (ok)
                {
                    j++;
                    while (j < s.Length && char.IsLetter(s[j])) j++;   // flags
                    sb.Append(s, i, j - i); i = j; lastSig = ')'; lastWord = ""; continue;
                }
            }
            if (ch == '<' && i + 1 < s.Length && char.IsLetter(s[i + 1]) && (lastSig is '=' or '(' or ',' or ':' or '[' or '\0' || lastWord == "return"))
            {
                var pos = i;
                var pieces = ParseElement(s, ref pos);
                if (pieces is not null)
                {
                    sb.Append("XML(").Append(string.Join(" + ", pieces)).Append(')');
                    i = pos; lastSig = ')'; lastWord = ""; continue;
                }
            }
            sb.Append(ch);
            if (char.IsLetterOrDigit(ch) || ch is '_' or '$') { lastWord = (char.IsLetterOrDigit(i > 0 ? s[i - 1] : ' ') || (i > 0 && s[i - 1] is '_' or '$') ? lastWord : "") + ch; lastSig = ch; }
            else if (!char.IsWhiteSpace(ch)) { lastSig = ch; lastWord = ""; }
            i++;
        }
        return sb.ToString();
    }

    private static string Q(string text) => "'" + text.Replace("\\", "\\\\").Replace("'", "\\'").Replace("\r", "\\r").Replace("\n", "\\n") + "'";

    private static string Braced(string s, ref int i)
    {
        // s[i] == '{'; returns the expression text and moves past the matching '}'
        var depth = 0; var start = i + 1; char quote = '\0';
        for (; i < s.Length; i++)
        {
            var c = s[i];
            if (quote != '\0') { if (c == '\\') i++; else if (c == quote) quote = '\0'; continue; }
            if (c is '"' or '\'') quote = c;
            else if (c == '{') depth++;
            else if (c == '}') { depth--; if (depth == 0) { var e = s[start..i]; i++; return e; } }
        }
        throw new FormatException("Unbalanced { in XML literal.");
    }

    private static List<string>? ParseElement(string s, ref int i)
    {
        try
        {
            var pieces = new List<string>();
            var p = i + 1;
            var nameStart = p;
            while (p < s.Length && (char.IsLetterOrDigit(s[p]) || s[p] is '_' or ':' or '.' or '-')) p++;
            var name = s[nameStart..p];
            if (name.Length == 0) return null;
            pieces.Add(Q("<" + name));
            while (true)
            {
                while (p < s.Length && char.IsWhiteSpace(s[p])) p++;
                if (p >= s.Length) return null;
                if (s[p] == '/' && p + 1 < s.Length && s[p + 1] == '>') { pieces.Add(Q("/>")); i = p + 2; return pieces; }
                if (s[p] == '>') { p++; break; }
                var an = p;
                while (p < s.Length && (char.IsLetterOrDigit(s[p]) || s[p] is '_' or ':' or '.' or '-')) p++;
                if (p == an) return null;
                var attr = s[an..p];
                while (p < s.Length && char.IsWhiteSpace(s[p])) p++;
                if (p >= s.Length || s[p] != '=') return null;
                p++;
                while (p < s.Length && char.IsWhiteSpace(s[p])) p++;
                pieces.Add(Q(" " + attr + "=\""));
                if (s[p] == '{') { var ex = Braced(s, ref p); pieces.Add($"__X.lit({ex})"); }
                else if (s[p] is '"' or '\'')
                {
                    var q = s[p]; var e = s.IndexOf(q, p + 1); if (e < 0) return null;
                    var raw = s[(p + 1)..e];
                    var k = 0; var lit = new StringBuilder();
                    while (k < raw.Length)
                    {
                        if (raw[k] == '{')
                        {
                            if (lit.Length > 0) { pieces.Add(Q(lit.ToString().Replace("\"", "&quot;"))); lit.Clear(); }
                            var ex = Braced(raw, ref k); pieces.Add($"__X.lit({ex})");
                        }
                        else lit.Append(raw[k++]);
                    }
                    if (lit.Length > 0) pieces.Add(Q(lit.ToString().Replace("\"", "&quot;")));
                    p = e + 1;
                }
                else return null;
                pieces.Add(Q("\""));
            }
            pieces.Add(Q(">"));
            while (true)
            {
                if (p >= s.Length) return null;
                if (s[p] == '<' && p + 1 < s.Length && s[p + 1] == '/')
                {
                    var e = s.IndexOf('>', p); if (e < 0) return null;
                    pieces.Add(Q("</" + name + ">")); i = e + 1; return pieces;
                }
                if (s[p] == '<' && p + 8 < s.Length && string.CompareOrdinal(s, p, "<![CDATA[", 0, 9) == 0)
                {
                    var e = s.IndexOf("]]>", p, StringComparison.Ordinal); if (e < 0) return null;
                    pieces.Add(Q(System.Security.SecurityElement.Escape(s[(p + 9)..e]))); p = e + 3; continue;
                }
                if (s[p] == '<' && p + 1 < s.Length && char.IsLetter(s[p + 1]))
                {
                    var child = ParseElement(s, ref p); if (child is null) return null;
                    pieces.AddRange(child); continue;
                }
                if (s[p] == '{') { var ex = Braced(s, ref p); pieces.Add($"__X.lit({ex})"); continue; }
                var q2 = p;
                while (q2 < s.Length && s[q2] != '<' && s[q2] != '{') q2++;
                var text = s[p..q2];
                if (text.Trim().Length > 0) pieces.Add(Q(text.Replace("&", "&amp;").Replace("&amp;amp;", "&amp;")));
                p = q2;
            }
        }
        catch (FormatException) { return null; }
    }
    /// <summary>Classes a script may create with new Name(...) after importPackage: JavaScript built-ins and the Java/Mirth look-alikes above.</summary>
    public static readonly HashSet<string> KnownClasses = new(StringComparer.Ordinal)
    {
        "XML", "XMLList", "Date", "Array", "Object", "String", "Number", "RegExp", "Error", "Boolean", "Function", "Map", "Set", "WeakMap", "Promise", "TypeError", "RangeError", "SyntaxError", "Proxy",
        "ArrayList", "LinkedList", "Vector", "HashMap", "LinkedHashMap", "TreeMap", "Hashtable", "BufferedReader", "InputStreamReader", "StringReader", "StringBuilder",
        "HttpGet", "HttpPost", "HttpPut", "HttpDelete", "HttpPatch", "StringEntity", "DefaultHttpClient", "URL", "OutputStreamWriter", "BufferedWriter", "DataOutputStream",
        "SimpleDateFormat", "Namespace", "QName", "RawMessage", "File", "FileOutputStream", "FileInputStream", "BufferedOutputStream", "BufferedInputStream", "FileWriter", "FileReader", "PrintWriter",
        "ByteArrayOutputStream", "ByteArrayInputStream", "HSSFWorkbook", "XSSFWorkbook", "BasicNameValuePair", "UrlEncodedFormEntity"
    };

    /// <summary>Reasons a Mirth script cannot run here (Java classes, XML literals and similar).</summary>
    public static List<string> Blockers(string code)
    {
        var list = new List<string>();
        void Add(string pattern, string why) { if (Regex.IsMatch(code, pattern)) list.Add(why); }
        // Java classes NexBridge imitates (HttpClient, java.util lists and maps, BufferedReader) are not blockers
        var java = Regex.Replace(code, @"importPackage\(\s*Packages\.(org\.apache\.(http|poi|commons\.codec)[\w.]*|java\.(util|io|lang|net|text))\s*\)|\b(Packages\.)?java\.(util\.(ArrayList|LinkedList|Vector|HashMap|LinkedHashMap|TreeMap|Hashtable|Date)|io\.(BufferedReader|InputStreamReader|StringReader|OutputStreamWriter|BufferedWriter|DataOutputStream|File|FileOutputStream|FileInputStream|BufferedInputStream|BufferedOutputStream|FileWriter|FileReader|PrintWriter|ByteArrayOutputStream|ByteArrayInputStream)|lang\.(String|StringBuilder|Integer|Double|System)|net\.(URL|HttpURLConnection|HttpsURLConnection|URLEncoder|URLDecoder)|text\.SimpleDateFormat|util\.Base64)\b|\b(Packages\.)?org\.apache\.(http|poi|commons\.codec\.binary)\.[\w.]+|\b(Packages\.)?java\.lang\.Runtime\.getRuntime\(\)\.exec\(\s*(?=['""]mkdir\s)", "");
        // also Java classes written without the Packages. prefix (new org.apache.poi..., com.foo.Bar.method())
        java = Regex.Replace(java, @"'(?:[^'\\\n]|\\.)*'|""(?:[^""\\\n]|\\.)*""", "''");   // a driver name in quotes is not Java code
        java = Regex.Replace(java, @"/\*[\s\S]*?\*/|//[^\n]*", "");                     // nor is a class named in a comment
        // importPackage / importClass do nothing here; what matters is whether the script then creates a class NexBridge does not have
        var imports = Regex.IsMatch(Regex.Replace(code, @"/\*[\s\S]*?\*/|//[^\n]*", ""), @"\bimport(Package|Class)\s*\(");
        java = Regex.Replace(java, @"\bimport(Package|Class)\s*\([^)]*\)\s*;?", "");
        if (imports)
        {
            var declared = Regex.Matches(java, @"\bfunction\s+([A-Z]\w*)|\b(?:var|let|const)\s+([A-Z]\w*)\s*=").Select(m => m.Groups[1].Success ? m.Groups[1].Value : m.Groups[2].Value).ToHashSet();
            var missing = Regex.Matches(java, @"\bnew\s+([A-Z]\w*)\s*\(").Select(m => m.Groups[1].Value).Where(n => !KnownClasses.Contains(n) && !declared.Contains(n)).Distinct().ToList();
            if (missing.Count > 0) list.Add("Java classes (" + string.Join(", ", missing.Take(5)) + ")");
        }
        if (Regex.IsMatch(java, @"\bPackages\.|\bnew\s+java\.|\bjava\.(lang|io|util|sql|net|text|nio|security)\.|\bJavaImporter\b|\bnew\s+Packages|\bimportPackage\(\s*(Packages\.)?(java|javax|org|com|net)\.|\b(new\s+)?(javax|org|com)\.[a-z]\w*\.[a-z][\w.]*\.[A-Z]\w*")) list.Add("Java classes");
        Add(@"\.getConnection\(\)|\bDriverManager\b|\bprepareStatement\(", "direct JDBC connections (use executeCachedQuery or executeUpdate)");
        Add(@"\bAttachmentUtil\b|\bObjectUtil\b|\bXmlUtil\b", "Mirth utility classes (AttachmentUtil, ObjectUtil, XmlUtil)");
        // SerializerFactory is provided for getSerializer(...).toXML / fromXML; other serializer methods are not
        Add(@"\bSerializerFactory\s*\.\s*(?!getSerializer\b|getHL7Serializer\b)\w+", "SerializerFactory methods other than getSerializer");
        Add(@"\bnew\s+(String|Date|Array|Object)\s*\(\s*\)\.getClass|\bgetClass\(\)", "Java reflection");
        Add(@"\bsource(Map)?\.get\(\s*['""]fileName", "");     // supported later through sourceMap
        list.RemoveAll(string.IsNullOrEmpty);
        return list.Distinct().ToList();
    }
}
