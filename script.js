(() => {
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => [...document.querySelectorAll(s)];
  let supabaseClient, currentUser, songs = [], playlists = [], voicebanks = [], authMode = "login", editingSongId = null, editingVoicebankId = null;
  const audio = $("#audioPlayer");
  const escapeHtml = (s="") => String(s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const toast = (msg) => { const el=$("#toast"); el.textContent=msg; el.classList.add("show"); setTimeout(()=>el.classList.remove("show"),2800); };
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
  function voicebankNames(song){
    const ids=song.voicebank_ids||[];
    return ids.map(id=>voicebanks.find(v=>v.id===id)?.name).filter(Boolean);
  }
  async function renderSongs(target, list){
    const el=$(target); if(!list.length){el.innerHTML=empty("Chưa có bài hát nào ở đây. Hãy thêm một bài trong Dashboard nhé ♡");return;}
    el.innerHTML=list.map(s=>{
      const names=voicebankNames(s);
      return `<article class="song-card" data-id="${s.id}">
        <div class="cover" data-cover="${s.id}">♫</div>
        <h4 title="${escapeHtml(s.title)}">${escapeHtml(s.title)}</h4>
        <p>${escapeHtml(s.producer||"Unknown producer")} ${s.genre?`· ${escapeHtml(s.genre)}`:""}</p>
        <p class="song-voicebanks">${names.length?`☁ ${names.map(escapeHtml).join(" · ")}`:"☁ Chưa gắn voicebank"}</p>
        <div class="card-actions"><button class="small-btn play" data-play="${s.id}">▶ Play</button><button class="small-btn" data-fav="${s.id}">${s.is_favorite?"♥":"♡"}</button><button class="small-btn edit" data-edit="${s.id}">✎ Sửa</button></div>
      </article>`;
    }).join("");
    for(const s of list){ if(s.artwork_path){const url=await signedUrl("meowto-artwork",s.artwork_path);const cover=el.querySelector(`[data-cover="${s.id}"]`);if(url&&cover)cover.innerHTML=`<img src="${url}" alt="">`;}}
    el.querySelectorAll("[data-play]").forEach(b=>b.addEventListener("click",()=>playSong(b.dataset.play)));
    el.querySelectorAll("[data-fav]").forEach(b=>b.addEventListener("click",()=>toggleFavorite(b.dataset.fav)));
    el.querySelectorAll("[data-edit]").forEach(b=>b.addEventListener("click",()=>startEdit(b.dataset.edit)));
  }
  async function loadAll(){
    const [sr,pr,vr,rel]=await Promise.all([
      supabaseClient.from("songs").select("*").order("created_at",{ascending:false}),
      supabaseClient.from("playlists").select("*").order("sort_order"),
      supabaseClient.from("voicebanks").select("*").order("name"),
      supabaseClient.from("song_voicebanks").select("song_id,voicebank_id")
    ]);
    if(sr.error) toast("Không tải được bài hát: "+sr.error.message); else songs=sr.data||[];
    if(pr.error) console.warn("Playlists:",pr.error); else playlists=pr.data||[];
    if(vr.error){console.warn("Voicebanks:",vr.error);voicebanks=[];} else voicebanks=vr.data||[];
    if(rel.error) console.warn("Song voicebanks:",rel.error);
    const relations=rel.data||[];
    songs.forEach(s=>s.voicebank_ids=relations.filter(r=>r.song_id===s.id).map(r=>r.voicebank_id));
    await renderSongs("#homeSongs",songs.slice(0,4));
    await renderSongs("#librarySongs",songs);
    await renderSongs("#favoriteSongs",songs.filter(s=>s.is_favorite));
    $("#songCount").textContent=`${songs.length} songs`;
    renderPlaylists(); await renderVoicebanks(); renderVoicebankChoices();
  }
  async function playSong(id){
    const s=songs.find(x=>x.id===id);if(!s)return;
    if(!s.audio_path){toast("Bài này chưa có file audio.");return;}
    const url=await signedUrl("meowto-audio",s.audio_path);if(!url){toast("Không mở được file nhạc.");return;}
    audio.src=url;audio.play().catch(()=>toast("Trình duyệt chưa cho phép phát tự động."));
    const names=voicebankNames(s);
    $("#playerTitle").textContent=s.title;$("#playerProducer").textContent=[s.producer||"Unknown producer",names.join(" · ")].filter(Boolean).join(" • ");
    const cover=await signedUrl("meowto-artwork",s.artwork_path);$("#playerCover").innerHTML=cover?`<img src="${cover}" style="width:100%;height:100%;object-fit:cover;border-radius:11px">`:"♫";
  }
  async function toggleFavorite(id){
    const s=songs.find(x=>x.id===id);if(!s)return;
    const {error}=await supabaseClient.from("songs").update({is_favorite:!s.is_favorite}).eq("id",id);
    if(error){toast("Không cập nhật được: "+error.message);return;}
    s.is_favorite=!s.is_favorite;await refreshSongViews();
  }
  async function refreshSongViews(){await renderSongs("#librarySongs",songs);await renderSongs("#favoriteSongs",songs.filter(x=>x.is_favorite));await renderSongs("#homeSongs",songs.slice(0,4));$("#songCount").textContent=`${songs.length} songs`;}
  function renderPlaylists(){const el=$("#playlistList");el.innerHTML=playlists.length?playlists.map(p=>`<div class="list-tile"><b>▤ ${escapeHtml(p.name)}</b><small>${escapeHtml(p.theme||"Personal playlist")}</small></div>`).join(""):empty("Bạn chưa tạo playlist nào.");}
  async function renderVoicebanks(){
    const el=$("#voicebankList");
    if(!voicebanks.length){el.innerHTML=empty("Chưa có voicebank nào trong bộ sưu tập.");return;}
    el.innerHTML=voicebanks.map(v=>`<article class="voicebank-card">
      <div class="voicebank-avatar" data-vb-avatar="${v.id}"><span>☁</span></div>
      <div class="voicebank-card-info"><b>${escapeHtml(v.name)}</b><small>Voicebank</small>
        <div class="voicebank-card-actions"><button class="small-btn edit" type="button" data-edit-voicebank="${v.id}">✎ Sửa</button></div>
      </div>
    </article>`).join("");
    for(const v of voicebanks){
      if(v.avatar_path){
        const url=await signedUrl("meowto-artwork",v.avatar_path);
        const avatar=el.querySelector(`[data-vb-avatar="${v.id}"]`);
        if(url&&avatar)avatar.innerHTML=`<img src="${url}" alt="${escapeHtml(v.name)}">`;
      }
    }
    el.querySelectorAll("[data-edit-voicebank]").forEach(b=>b.addEventListener("click",()=>startEditVoicebank(b.dataset.editVoicebank)));
  }
  function resetVoicebankForm(){
    const form=$("#voicebankForm");form.reset();editingVoicebankId=null;
    $("#voicebankSubmit").textContent="＋ Add";
    $("#cancelVoicebankEdit").classList.add("hidden");
    $("#voicebankPreview").innerHTML="<span>☁</span><small>Ảnh xem trước</small>";
    $("#voicebankMessage").textContent="Có thể bỏ trống ảnh nếu chưa muốn thêm.";
  }
  function startEditVoicebank(id){
    const v=voicebanks.find(x=>x.id===id);if(!v)return;
    editingVoicebankId=id;
    $("#voicebankForm").elements.namedItem("name").value=v.name||"";
    $("#voicebankAvatar").value="";
    $("#voicebankSubmit").textContent="Lưu thay đổi ♡";
    $("#cancelVoicebankEdit").classList.remove("hidden");
    $("#voicebankMessage").textContent="Chọn ảnh mới nếu muốn thay ảnh hiện tại. Bỏ trống để giữ ảnh cũ.";
    const preview=$("#voicebankPreview");
    if(v.avatar_path){
      signedUrl("meowto-artwork",v.avatar_path).then(url=>{
        if(url)preview.innerHTML=`<img src="${url}" alt="Ảnh hiện tại"><small>Ảnh hiện tại</small>`;
        else preview.innerHTML="<span>☁</span><small>Chưa có ảnh xem trước</small>";
      });
    }else preview.innerHTML="<span>☁</span><small>Chưa có ảnh</small>";
    window.scrollTo({top:0,behavior:"smooth"});
  }
  async function uploadVoicebankAvatar(file){
    if(!file||!file.size)return null;
    if(!file.type.startsWith("image/"))throw new Error("Ảnh profile phải là file hình ảnh.");
    if(file.size>5*1024*1024)throw new Error("Ảnh quá lớn. Vui lòng chọn ảnh dưới 5 MB.");
    const path=`${currentUser.id}/voicebanks/${safeName(file)}`;
    const {error}=await supabaseClient.storage.from("meowto-artwork").upload(path,file,{upsert:false,contentType:file.type});
    if(error)throw error;
    return path;
  }
  function renderVoicebankChoices(){
    const el=$("#voicebankChoices");if(!el)return;
    el.innerHTML=voicebanks.length?voicebanks.map(v=>`<label class="voicebank-option"><input type="checkbox" name="voicebank_ids" value="${v.id}"><span>${escapeHtml(v.name)}</span></label>`).join(""):'<span class="muted">Chưa có voicebank. Thêm ở mục Voicebanks trước nhé.</span>';
  }
  function selectedVoicebankIds(){return $$("#voicebankChoices input:checked").map(x=>x.value);}
  async function saveSongVoicebanks(songId, ids){
    const {error:delError}=await supabaseClient.from("song_voicebanks").delete().eq("song_id",songId);
    if(delError)throw delError;
    if(ids.length){const rows=ids.map(voicebank_id=>({song_id:songId,voicebank_id}));const {error}=await supabaseClient.from("song_voicebanks").insert(rows);if(error)throw error;}
  }
  async function uploadFile(bucket,file){
    if(!file||!file.size)return null;
    const path=`${currentUser.id}/${safeName(file)}`;
    const {error}=await supabaseClient.storage.from(bucket).upload(path,file,{upsert:false,contentType:file.type||"application/octet-stream"});
    if(error)throw error;return path;
  }
  function resetSongForm(){
    const form=$("#songForm");form.reset();editingSongId=null;
    $("#songFormTitle").textContent="✿ Add a new song";$("#songSubmit").textContent="Upload song ♡";$("#cancelEdit").classList.add("hidden");
    $$("#voicebankChoices input").forEach(x=>x.checked=false);$("#uploadMessage").textContent="";
  }
  function startEdit(id){
    const s=songs.find(x=>x.id===id);if(!s)return;
    editingSongId=id;const form=$("#songForm");
    for(const key of ["title","producer","genre","youtube_url","description"]){const field=form.elements.namedItem(key);if(field)field.value=s[key]||"";}
    $$("#voicebankChoices input").forEach(x=>x.checked=(s.voicebank_ids||[]).includes(x.value));
    $("#songFormTitle").textContent="✎ Edit song";$("#songSubmit").textContent="Save changes ♡";$("#cancelEdit").classList.remove("hidden");
    showPage("dashboard");window.scrollTo({top:0,behavior:"smooth"});message($("#uploadMessage"),"Đang chỉnh sửa bài hát. Bỏ trống file nếu muốn giữ file cũ.");
  }
  async function enterApp(user){
    currentUser=user;$("#authView").classList.add("hidden");$("#appView").classList.remove("hidden");
    $("#userEmail").textContent=user.email||"Your account";$("#topEmail").textContent=user.email||"Signed in";
    await loadAll();showPage("home");
  }
  function init(){
    if(!window.supabase||!window.MEOWTO_SUPABASE_URL||!window.MEOWTO_SUPABASE_KEY){$("#authMessage").textContent="Thiếu cấu hình Supabase trong config.js.";return;}
    supabaseClient=window.supabase.createClient(window.MEOWTO_SUPABASE_URL,window.MEOWTO_SUPABASE_KEY);
    $$('[data-auth-mode]').forEach(b=>b.addEventListener("click",()=>{authMode=b.dataset.authMode;$$('[data-auth-mode]').forEach(x=>x.classList.toggle("active",x===b));$("#authSubmit").textContent=authMode==="login"?"Đăng nhập":"Tạo tài khoản";$("#authPassword").autocomplete=authMode==="login"?"current-password":"new-password";$("#authMessage").textContent="";}));
    $("#authForm").addEventListener("submit",async e=>{
      e.preventDefault();const email=$("#authEmail").value.trim(),password=$("#authPassword").value;const btn=$("#authSubmit");btn.disabled=true;btn.textContent="Đang xử lý...";
      const result=authMode==="login"?await supabaseClient.auth.signInWithPassword({email,password}):await supabaseClient.auth.signUp({email,password});
      btn.disabled=false;btn.textContent=authMode==="login"?"Đăng nhập":"Tạo tài khoản";
      if(result.error){message($("#authMessage"),result.error.message,true);return;}
      if(authMode==="signup"&&!result.data.session){message($("#authMessage"),"Đăng ký thành công! Hãy kiểm tra email để xác nhận tài khoản.");return;}
      if(result.data.user)await enterApp(result.data.user);
    });
    supabaseClient.auth.onAuthStateChange(async(_event,session)=>{if(session?.user&&!currentUser)await enterApp(session.user);if(!session){currentUser=null;$("#appView").classList.add("hidden");$("#authView").classList.remove("hidden");}});
    supabaseClient.auth.getSession().then(({data})=>{if(data.session&&!currentUser)enterApp(data.session.user);});
    $$(".nav-item").forEach(b=>b.addEventListener("click",()=>showPage(b.dataset.page)));
    $$('[data-go]').forEach(b=>b.addEventListener("click",()=>showPage(b.dataset.go)));
    $("#logoutBtn").addEventListener("click",()=>supabaseClient.auth.signOut());
    $("#searchInput").addEventListener("input",e=>{const q=e.target.value.toLowerCase();renderSongs("#librarySongs",songs.filter(s=>[s.title,s.producer,s.genre,...voicebankNames(s)].some(v=>(v||"").toLowerCase().includes(q))));});
    $("#cancelEdit").addEventListener("click",resetSongForm);
    $("#songForm").addEventListener("submit",async e=>{
      e.preventDefault();const form=e.currentTarget,fd=new FormData(form),btn=$("#songSubmit"),wasEditing=!!editingSongId;btn.disabled=true;message($("#uploadMessage"),wasEditing?"Đang lưu thay đổi...":"Đang tải lên...");
      try{
        const audioPath=await uploadFile("meowto-audio",fd.get("audio"));
        const artworkPath=await uploadFile("meowto-artwork",fd.get("artwork"));
        const payload={title:fd.get("title").trim(),producer:fd.get("producer").trim()||null,genre:fd.get("genre").trim()||null,youtube_url:fd.get("youtube_url").trim()||null,description:fd.get("description").trim()||null};
        if(audioPath)payload.audio_path=audioPath;if(artworkPath)payload.artwork_path=artworkPath;
        let songId=editingSongId;
        if(editingSongId){const {error}=await supabaseClient.from("songs").update(payload).eq("id",editingSongId);if(error)throw error;}
        else{payload.user_id=currentUser.id;const {data,error}=await supabaseClient.from("songs").insert(payload).select("id").single();if(error)throw error;songId=data.id;}
        await saveSongVoicebanks(songId,selectedVoicebankIds());
        await loadAll();resetSongForm();showPage("library");toast(wasEditing?"Đã cập nhật bài hát ♡":"Đã thêm bài hát ♡");
      }catch(err){message($("#uploadMessage"),"Lỗi: "+err.message,true);}finally{btn.disabled=false;}
    });
    $("#playlistForm").addEventListener("submit",async e=>{e.preventDefault();const form=e.currentTarget,name=new FormData(form).get("name").trim();const {error}=await supabaseClient.from("playlists").insert({user_id:currentUser.id,name});if(error){toast(error.message);return;}form.reset();const {data}=await supabaseClient.from("playlists").select("*").order("sort_order");playlists=data||[];renderPlaylists();toast("Đã tạo playlist ♡");});
    $("#voicebankAvatar").addEventListener("change",e=>{
      const file=e.target.files?.[0],preview=$("#voicebankPreview");
      if(!file){preview.innerHTML="<span>☁</span><small>Ảnh xem trước</small>";return;}
      if(!file.type.startsWith("image/")){toast("Vui lòng chọn file ảnh.");e.target.value="";return;}
      if(file.size>5*1024*1024){toast("Ảnh tối đa 5 MB nhé.");e.target.value="";return;}
      const reader=new FileReader();
      reader.onload=()=>preview.innerHTML=`<img src="${reader.result}" alt="Ảnh xem trước"><small>Ảnh xem trước</small>`;
      reader.readAsDataURL(file);
    });
    $("#cancelVoicebankEdit").addEventListener("click",resetVoicebankForm);
    $("#voicebankForm").addEventListener("submit",async e=>{
      e.preventDefault();
      const form=e.currentTarget,fd=new FormData(form),name=String(fd.get("name")||"").trim();
      const file=fd.get("avatar"),btn=$("#voicebankSubmit");
      btn.disabled=true;message($("#voicebankMessage"),editingVoicebankId?"Đang lưu thay đổi...":"Đang thêm voicebank...");
      try{
        const avatarPath=await uploadVoicebankAvatar(file);
        const payload={name};
        if(avatarPath)payload.avatar_path=avatarPath;
        let error;
        if(editingVoicebankId){
          ({error}=await supabaseClient.from("voicebanks").update(payload).eq("id",editingVoicebankId));
        }else{
          payload.user_id=currentUser.id;
          ({error}=await supabaseClient.from("voicebanks").insert(payload));
        }
        if(error)throw error;
        const {data,error:loadError}=await supabaseClient.from("voicebanks").select("*").order("name");
        if(loadError)throw loadError;
        voicebanks=data||[];resetVoicebankForm();await renderVoicebanks();renderVoicebankChoices();
        toast("Đã lưu voicebank ♡");
      }catch(err){message($("#voicebankMessage"),"Lỗi: "+err.message,true);}
      finally{btn.disabled=false;}
    });
  }
  document.addEventListener("DOMContentLoaded",init);
})();
