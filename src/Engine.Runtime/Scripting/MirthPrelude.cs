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
              length:function(){ return items.length; },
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
                if(/^\d+$/.test(k)){ var i=Number(k); var node=items[i]; if(!node){ var base=ensure()[0]; var par=base.p; while(flatKids([par],base.n).length<=i){ var n=new Node(base.n); n.p=par; par.c.push(n); node=n; } } assign(node,v); return true; }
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
            var entity = { __text: String(r.Body), getContentLength: function(){ return String(r.Body).length; }, getContent: function(){ return { __text: String(r.Body) }; }, getContentType: function(){ var c = headers.filter(function(x){ return x[0].toLowerCase() === 'content-type'; })[0]; return { getValue: function(){ return c ? c[1] : ''; } }; } };
            return { getStatusLine: function(){ return { getStatusCode: function(){ return r.Status; }, getReasonPhrase: function(){ return r.Reason; }, toString: function(){ return 'HTTP/1.1 ' + r.Status + ' ' + r.Reason; } }; },
                     getEntity: function(){ return entity; }, getFirstHeader: function(n){ var x = headers.filter(function(h){ return h[0].toLowerCase() === String(n).toLowerCase(); })[0]; return x ? { getValue: function(){ return x[1]; }, getName: function(){ return x[0]; } } : null; },
                     getAllHeaders: function(){ return headers.map(function(x){ return { getName: function(){ return x[0]; }, getValue: function(){ return x[1]; } }; }); }, close: function(){}, toString: function(){ return 'HTTP/1.1 ' + r.Status + ' ' + r.Reason; } }; };
          this.getConnectionManager = function(){ return { shutdown: function(){} }; }; this.close = function(){}; }
        var HttpClients = { createDefault: function(){ return new DefaultHttpClient(); }, custom: function(){ return { build: function(){ return new DefaultHttpClient(); } }; } }, HttpClientBuilder = { create: function(){ return HttpClients.custom(); } };
        var EntityUtils = { toString: function(e){ return e ? String(e.__text) : null; }, consume: function(){} };
        var Packages = { java: java, org: { apache: { http: { client: { methods: { HttpGet: HttpGet, HttpPost: HttpPost, HttpPut: HttpPut, HttpDelete: HttpDelete }, entity: {} }, impl: { client: { DefaultHttpClient: DefaultHttpClient, HttpClients: HttpClients } }, util: { EntityUtils: EntityUtils }, entity: { StringEntity: StringEntity, ContentType: ContentType }, message: {} } } } };
        var __mapOf = function(o){ return { get:function(k){ return o.hasOwnProperty(k)?o[k]:null; }, put:function(k,v){ o[k]=v; }, containsKey:function(k){ return o.hasOwnProperty(k); }, remove:function(k){ delete o[k]; } }; };
        var connectorMap = __mapOf({}); var responseMap = __mapOf({});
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
        var FileUtil = { read:function(p){ return __file.Read(String(p)); }, readBytes:function(p){ return __file.ReadBase64(String(p)); }, write:function(p, append, data){ __file.Write(String(p), !!append, String(data)); }, exists:function(p){ return __file.Exists(String(p)); }, deleteFile:function(p){ __file.Delete(String(p)); }, encode:function(s){ return Base64.encode(String(s)); }, decode:function(s){ return Base64.decode(String(s)); } };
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
        var s = Regex.Replace(TranslateLiterals(code), @"default\s+xml\s+namespace\s*=\s*[^;\n]*;?", "");
        s = Regex.Replace(s, @"\.@([A-Za-z_][\w\-]*)", "['@$1']");
        s = Regex.Replace(s, @"\.\.([A-Za-z_][\w\-]*)", ".descendants('$1')");
        s = RewriteForEach(s);
        return s;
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
    /// <summary>Reasons a Mirth script cannot run here (Java classes, XML literals and similar).</summary>
    public static List<string> Blockers(string code)
    {
        var list = new List<string>();
        void Add(string pattern, string why) { if (Regex.IsMatch(code, pattern)) list.Add(why); }
        // Java classes NexBridge imitates (HttpClient, java.util lists and maps, BufferedReader) are not blockers
        var java = Regex.Replace(code, @"importPackage\(\s*Packages\.(org\.apache\.http[\w.]*|java\.(util|io|lang))\s*\)|\b(Packages\.)?java\.(util\.(ArrayList|LinkedList|Vector|HashMap|LinkedHashMap|TreeMap|Hashtable|Date)|io\.(BufferedReader|InputStreamReader|StringReader)|lang\.(String|StringBuilder|Integer|Double|System))\b|\bPackages\.org\.apache\.http\.[\w.]+", "");
        if (Regex.IsMatch(java, @"\bPackages\.|\bnew\s+java\.|\bjava\.(lang|io|util|sql|net)\.|\bJavaImporter\b|\bnew\s+Packages|\bimportPackage\(\s*(Packages\.)?(java|javax|org|com|net)\.")) list.Add("Java classes");
        Add(@"\.getConnection\(\)|\bDriverManager\b|\bprepareStatement\(", "direct JDBC connections (use executeCachedQuery or executeUpdate)");
        Add(@"\bHTTPUtil\b|\bSMTPConnectionFactory\b|\bAttachmentUtil\b|\bSerializerFactory\b|\bObjectUtil\b|\bXmlUtil\b", "Mirth utility classes (HTTPUtil, e-mail, attachments)");
        Add(@"\bnew\s+(String|Date|Array|Object)\s*\(\s*\)\.getClass|\bgetClass\(\)", "Java reflection");
        Add(@"\bsource(Map)?\.get\(\s*['""]fileName", "");     // supported later through sourceMap
        list.RemoveAll(string.IsNullOrEmpty);
        return list.Distinct().ToList();
    }
}
