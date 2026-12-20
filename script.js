(() => {
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => [...document.querySelectorAll(s)];
  let supabaseClient, currentUser, songs = [], playlists = [], voicebanks = [], authMode = "login";
  const audio = $("#audioPlayer");
  const escapeHtml = (s="") => String(s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const toast = (msg) => { const el=$("#toast"); el.textContent=msg; el.classList.add("show"); setTimeout(()=>el.classList.remove("show"),2600); };
  const message = (el, msg, error=false) => { el.textContent=msg; el.style.color=error?"#bd5d75":"#6da58f"; };
  const fileExt = (f) => (f.name.split(".").pop() || "bin").toLowerCase().replace(/[^a-z0-9]/g,"");
  const safeName = (f) => `${crypto.randomUUID()}.${fileExt(f)}`;

  function showPage(name) {
    $$(".page").forEach(p=>p.classList.toggle("active",p.id===`page-${name}`));
    $$(".nav-item").forEach(b=>b.classList.toggle("active",b.dataset.page===name));
    const titles={home:"Welcome home ♡",library:"Music Library",dashboard:"Dashboard",favorites:"Favorites ♡",playlists:"My Playlists",voicebanks:"Voicebanks"};
    $("#pageHeading").textContent=titles[name]||"Meowto Archive";
    if(name==="library") renderSongs("#librarySongs", songs);
    if(name==="favorites") renderSongs("#favoriteSongs", songs.filter(s=>s.is_favorite));
  }
  function empty(text){return `<div class="empty">${escapeHtml(text)}</div>`;}
  async function signedUrl(bucket,path){
    if(!path) return null;
    const {data,error}=await supabaseClient.storage.from(bucket).createSignedUrl(path,3600);
    if(error){console.warn(error);return null;} return data.signedUrl;
  }
  async function renderSongs(target, list){
    const el=$(target); if(!list.length){el.innerHTML=empty("Chưa có bài hát nào ở đây. Hãy thêm một bài trong Dashboard nhé ♡");return;}
    el.innerHTML=list.map(s=>`<article class="song-card" data-id="${s.id}">
      <div class="cover" data-cover="${s.id}">♫</div>
      <h4 title="${escapeHtml(s.title)}">${escapeHtml(s.title)}</h4>
      <p>${escapeHtml(s.producer||"Unknown producer")} ${s.genre?`· ${escapeHtml(s.genre)}`:""}</p>
      <div class="card-actions"><button class="small-btn play" data-play="${s.id}">▶ Play</button><button class="small-btn" data-fav="${s.id}">${s.is_favorite?"♥":"♡"}</button></div>
    </article>`).join("");
    for(const s of list){ if(s.artwork_path){const url=await signedUrl("meowto-artwork",s.artwork_path);const cover=el.querySelector(`[data-cover="${s.id}"]`);if(url&&cover)cover.innerHTML=`<img src="${url}" alt="">`;}}
    el.querySelectorAll("[data-play]").forEach(b=>b.addEventListener("click",()=>playSong(b.dataset.play)));
    el.querySelectorAll("[data-fav]").forEach(b=>b.addEventListener("click",()=>toggleFavorite(b.dataset.fav)));
  }
  async function loadAll(){
    const [sr,pr,vr]=await Promise.all([
      supabaseClient.from("songs").select("*").order("created_at",{ascending:false}),
      supabaseClient.from("playlists").select("*").order("sort_order"),
      supabaseClient.from("voicebanks").select("*").order("name")
    ]);
    if(sr.error) toast("Không tải được bài hát: "+sr.error.message); else songs=sr.data||[];
    if(pr.error) console.warn(pr.error); else playlists=pr.data||[];
    if(vr.error) console.warn(vr.error); else voicebanks=vr.data||[];
    await renderSongs("#homeSongs",songs.slice(0,4));
    await renderSongs("#librarySongs",songs);
    await renderSongs("#favoriteSongs",songs.filter(s=>s.is_favorite));
    $("#songCount").textContent=`${songs.length} songs`;
    renderPlaylists(); renderVoicebanks();
  }
  async function playSong(id){
    const s=songs.find(x=>x.id===id); if(!s)return;
    if(!s.audio_path){toast("Bài này chưa có file audio.");return;}
    const url=await signedUrl("meowto-audio",s.audio_path);if(!url){toast("Không mở được file nhạc.");return;}
    audio.src=url;audio.play().catch(()=>toast("Trình duyệt chưa cho phép phát tự động."));
    $("#playerTitle").textContent=s.title;$("#playerProducer").textContent=s.producer||"Unknown producer";
    const cover=await signedUrl("meowto-artwork",s.artwork_path);$("#playerCover").innerHTML=cover?`<img src="${cover}" style="width:100%;height:100%;object-fit:cover;border-radius:11px">`:"♫";
  }
  async function toggleFavorite(id){
    const s=songs.find(x=>x.id===id);if(!s)return;
    const {error}=await supabaseClient.from("songs").update({is_favorite:!s.is_favorite}).eq("id",id);
    if(error){toast("Không cập nhật được: "+error.message);return;}
    s.is_favorite=!s.is_favorite;await renderSongs("#librarySongs",songs);await renderSongs("#favoriteSongs",songs.filter(x=>x.is_favorite));await renderSongs("#homeSongs",songs.slice(0,4));
  }
  function renderPlaylists(){const el=$("#playlistList");el.innerHTML=playlists.length?playlists.map(p=>`<div class="list-tile"><b>▤ ${escapeHtml(p.name)}</b><small>${escapeHtml(p.theme||"Personal playlist")}</small></div>`).join(""):empty("Bạn chưa tạo playlist nào.");}
  function renderVoicebanks(){const el=$("#voicebankList");el.innerHTML=voicebanks.length?voicebanks.map(v=>`<div class="list-tile"><b>☁ ${escapeHtml(v.name)}</b><small>Voicebank</small></div>`).join(""):empty("Chưa có voicebank nào trong bộ sưu tập.");}
  async function uploadFile(bucket,file){
    if(!file)return null;
    const path=`${currentUser.id}/${safeName(file)}`;
    const {error}=await supabaseClient.storage.from(bucket).upload(path,file,{upsert:false,contentType:file.type||"application/octet-stream"});
    if(error)throw error;return path;
  }
  async function enterApp(user){
    currentUser=user;$("#authView").classList.add("hidden");$("#appView").classList.remove("hidden");
    $("#userEmail").textContent=user.email||"Your account";$("#topEmail").textContent=user.email||"Signed in";
    await loadAll();showPage("home");
  }
  function init(){
    if(!window.supabase||!window.MEOWTO_SUPABASE_URL||!window.MEOWTO_SUPABASE_KEY){$("#authMessage").textContent="Thiếu cấu hình Supabase trong config.js.";return;}
    supabaseClient=window.supabase.createClient(window.MEOWTO_SUPABASE_URL,window.MEOWTO_SUPABASE_KEY);
    $$("[data-auth-mode]").forEach(b=>b.addEventListener("click",()=>{authMode=b.dataset.authMode;$$("[data-auth-mode]").forEach(x=>x.classList.toggle("active",x===b));$("#authSubmit").textContent=authMode==="login"?"Đăng nhập":"Tạo tài khoản";$("#authPassword").autocomplete=authMode==="login"?"current-password":"new-password";$("#authMessage").textContent="";}));
    $("#authForm").addEventListener("submit",async e=>{
      e.preventDefault();const email=$("#authEmail").value.trim(),password=$("#authPassword").value;const btn=$("#authSubmit");btn.disabled=true;btn.textContent="Đang xử lý...";
      const result=authMode==="login"?await supabaseClient.auth.signInWithPassword({email,password}):await supabaseClient.auth.signUp({email,password});
      btn.disabled=false;btn.textContent=authMode==="login"?"Đăng nhập":"Tạo tài khoản";
      if(result.error){message($("#authMessage"),result.error.message,true);return;}
      if(authMode==="signup"&&!result.data.session){message($("#authMessage"),"Đăng ký thành công! Hãy kiểm tra email để xác nhận tài khoản.");return;}
      if(result.data.user)await enterApp(result.data.user);
    });
    supabaseClient.auth.onAuthStateChange(async(_event,session)=>{if(session?.user&&!currentUser)await enterApp(session.user);if(!session){currentUser=null;$("#appView").classList.add("hidden");$("#authView").classList.remove("hidden");}});
    supabaseClient.auth.getSession().then(({data})=>{if(data.session)enterApp(data.session.user);});
    $$(".nav-item").forEach(b=>b.addEventListener("click",()=>showPage(b.dataset.page)));
    $$("[data-go]").forEach(b=>b.addEventListener("click",()=>showPage(b.dataset.go)));
    $("#logoutBtn").addEventListener("click",()=>supabaseClient.auth.signOut());
    $("#searchInput").addEventListener("input",e=>{const q=e.target.value.toLowerCase();renderSongs("#librarySongs",songs.filter(s=>[s.title,s.producer,s.genre].some(v=>(v||"").toLowerCase().includes(q))));});
    $("#songForm").addEventListener("submit",async e=>{
      e.preventDefault();const form=e.currentTarget,fd=new FormData(form),btn=form.querySelector("button[type=submit]");btn.disabled=true;message($("#uploadMessage"),"Đang tải lên...");
      try{
        const audioPath=await uploadFile("meowto-audio",fd.get("audio"));
        const artworkPath=await uploadFile("meowto-artwork",fd.get("artwork"));
        const payload={user_id:currentUser.id,title:fd.get("title").trim(),producer:fd.get("producer").trim()||null,genre:fd.get("genre").trim()||null,youtube_url:fd.get("youtube_url").trim()||null,description:fd.get("description").trim()||null,audio_path:audioPath,artwork_path:artworkPath};
        const {error}=await supabaseClient.from("songs").insert(payload);if(error)throw error;
        form.reset();message($("#uploadMessage"),"Đã thêm bài hát thành công ♡");await loadAll();showPage("library");
      }catch(err){message($("#uploadMessage"),"Lỗi: "+err.message,true);}finally{btn.disabled=false;}
    });
    $("#playlistForm").addEventListener("submit",async e=>{e.preventDefault();const form=e.currentTarget,name=new FormData(form).get("name").trim();const {error}=await supabaseClient.from("playlists").insert({user_id:currentUser.id,name});if(error){toast(error.message);return;}form.reset();const {data}=await supabaseClient.from("playlists").select("*").order("sort_order");playlists=data||[];renderPlaylists();toast("Đã tạo playlist ♡");});
    $("#voicebankForm").addEventListener("submit",async e=>{e.preventDefault();const form=e.currentTarget,name=new FormData(form).get("name").trim();const {error}=await supabaseClient.from("voicebanks").insert({user_id:currentUser.id,name});if(error){toast(error.message);return;}form.reset();const {data}=await supabaseClient.from("voicebanks").select("*").order("name");voicebanks=data||[];renderVoicebanks();toast("Đã thêm voicebank ♡");});
  }
  document.addEventListener("DOMContentLoaded",init);
})();