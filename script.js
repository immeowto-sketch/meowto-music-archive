(() => {
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => [...document.querySelectorAll(s)];
  let supabaseClient, currentUser, songs = [], playlists = [], voicebanks = [], authMode = "login", editingSongId = null, editingVoicebankId = null, activeVoicebankProfileId = null;
  let currentSongId=null, playQueue=[], queueIndex=-1, currentPlaylistId=null, lyricsOriginal="";
  let repeatCurrent=false, repeatPlaylist=false, language=localStorage.getItem("meowto-language")||"en";
  let theme=localStorage.getItem("meowto-theme")||"day";
  function applyTheme(value=theme){
    theme=value==="night"?"night":"day";
    document.documentElement.dataset.theme=theme;
    $$(".theme-choice").forEach(button=>button.classList.toggle("selected",button.dataset.theme===theme));
  }
  const audio = $("#audioPlayer");
  const escapeHtml = (s="") => String(s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const toast = (msg) => { const el=$("#toast"); el.textContent=msg; el.classList.add("show"); setTimeout(()=>el.classList.remove("show"),2800); };
  const message = (el, msg, error=false) => { el.textContent=msg; el.style.color=error?"#bd5d75":"#6da58f"; };
  const fileExt = (f) => (f.name.split(".").pop() || "bin").toLowerCase().replace(/[^a-z0-9]/g,"");
  const safeName = (f) => `${crypto.randomUUID()}.${fileExt(f)}`;

  function showPage(name) {
    $$(".page").forEach(p=>p.classList.toggle("active",p.id===`page-${name}`));
    $$(".nav-item").forEach(b=>b.classList.toggle("active",b.dataset.page===name));
    const titles={home:"Welcome home ♡",library:"Music Library",dashboard:"Dashboard",favorites:"Favorites ♡",playlists:"My Playlists",voicebanks:"Voicebanks","voicebank-profile":"Voicebank profile",language:"Language",theme:"Theme",account:"My Account","song-detail":"Song details"};
    $("#pageHeading").textContent=titles[name]||"Meowto Archive";
    if(name==="library") renderSongs("#librarySongs", songs);
    if(name==="favorites") renderSongs("#favoriteSongs", songs.filter(s=>s.is_favorite));
    applyLanguage(language);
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
    const el=$(target); if(!list.length){el.innerHTML=empty("No songs here yet. Add one from the Dashboard ♡");return;}
    el.innerHTML=list.map(s=>{
      const names=voicebankNames(s);
      return `<article class="song-card" data-id="${s.id}">
        <div class="cover" data-cover="${s.id}">♫</div>
        <h4 title="${escapeHtml(s.title)}">${escapeHtml(s.title)}</h4>
        <p>${escapeHtml(s.producer||"Unknown producer")} ${s.genre?`· ${escapeHtml(s.genre)}`:""}</p>
        <p class="song-voicebanks">${names.length?`☁ ${names.map(escapeHtml).join(" · ")}`:"☁ No voicebank linked"}</p>
        <div class="card-actions"><button class="small-btn play" data-play="${s.id}">▶ Play</button><button class="small-btn" data-fav="${s.id}">${s.is_favorite?"♥":"♡"}</button><button class="small-btn edit" data-edit="${s.id}">✎ Edit</button><button class="small-btn more" data-detail="${s.id}" aria-label="Song details">...</button><button class="small-btn danger" data-delete-song="${s.id}">Delete</button><button class="small-btn remove-playlist" data-remove-song="${s.id}">Delete from playlist</button></div>
        <div class="add-playlist-row"><select data-add-playlist="${s.id}" aria-label="Add to playlist"><option value="">＋ Add to playlist</option>${playlists.map(p=>`<option value="${p.id}">${escapeHtml(p.name)}</option>`).join("")}</select></div>
      </article>`;
    }).join("");
    for(const s of list){ if(s.artwork_path){const url=await signedUrl("meowto-artwork",s.artwork_path);const cover=el.querySelector(`[data-cover="${s.id}"]`);if(url&&cover)cover.innerHTML=`<img src="${url}" alt="">`;}}
    el.querySelectorAll("[data-play]").forEach(b=>b.addEventListener("click",()=>playSong(b.dataset.play,list.map(x=>x.id))));
    el.querySelectorAll("[data-fav]").forEach(b=>b.addEventListener("click",()=>toggleFavorite(b.dataset.fav)));
    el.querySelectorAll("[data-edit]").forEach(b=>b.addEventListener("click",()=>startEdit(b.dataset.edit)));
    el.querySelectorAll("[data-detail]").forEach(b=>b.addEventListener("click",()=>openSongDetail(b.dataset.detail)));
    el.querySelectorAll("[data-delete-song]").forEach(b=>b.addEventListener("click",()=>confirmDeleteSong(b.dataset.deleteSong)));
    el.querySelectorAll("[data-remove-song]").forEach(b=>b.addEventListener("click",()=>choosePlaylistToRemove(b.dataset.removeSong)));
    el.querySelectorAll("[data-add-playlist]").forEach(sel=>sel.addEventListener("change",()=>{if(sel.value)addSongToPlaylist(sel.value,sel.dataset.addPlaylist);sel.value="";}));
    applyLanguage(language);
  }
  async function loadAll(){
    const [sr,pr,vr,rel]=await Promise.all([
      supabaseClient.from("songs").select("*").order("created_at",{ascending:false}),
      supabaseClient.from("playlists").select("*").order("sort_order"),
      supabaseClient.from("voicebanks").select("*").order("name"),
      supabaseClient.from("song_voicebanks").select("song_id,voicebank_id")
    ]);
    if(sr.error) toast("Could not load songs: "+sr.error.message); else songs=sr.data||[];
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
  async function playSong(id, queue=null){
    if(queue){playQueue=queue.slice();queueIndex=playQueue.findIndex(x=>x===id);}
    else if(!playQueue.includes(id)){playQueue=[...songs.map(x=>x.id)];queueIndex=playQueue.indexOf(id);}
    else queueIndex=playQueue.indexOf(id);
    const s=songs.find(x=>x.id===id);if(!s)return; currentSongId=id;
    if(!s.audio_path){toast("This song has no audio file yet.");return;}
    const url=await signedUrl("meowto-audio",s.audio_path);if(!url){toast("Could not load audio file.");return;}
    audio.src=url;audio.play().catch(()=>toast("Your browser blocked playback. Press play to start."));
    const names=voicebankNames(s);
    $("#playerTitle").textContent=s.title;$("#playerProducer").textContent=[s.producer||"Unknown producer",names.join(" · ")].filter(Boolean).join(" • ");
    const cover=await signedUrl("meowto-artwork",s.artwork_path);$("#playerCover").innerHTML=cover?`<img src="${cover}" style="width:100%;height:100%;object-fit:cover;border-radius:11px">`:"♫";
  }

  async function nextInQueue(){
    if(repeatCurrent && currentSongId){audio.currentTime=0;audio.play().catch(()=>{});return;}
    if(!playQueue.length || queueIndex<0)return;
    if(queueIndex>=playQueue.length-1){
      if(repeatPlaylist){await playSong(playQueue[0]);return;}
      return;
    }
    const nextId=playQueue[queueIndex+1]; await playSong(nextId);
  }
  async function addSongToPlaylist(playlistId,songId){
    const {data:lastTrack,error:lastError}=await supabaseClient.from("playlist_tracks").select("sort_order").eq("playlist_id",playlistId).order("sort_order",{ascending:false}).limit(1).maybeSingle();
    if(lastError){toast("Could not read playlist order. Run the playlist reorder migration first.");return;}
    const nextOrder=(lastTrack?.sort_order??-1)+1;
    const {error}=await supabaseClient.from("playlist_tracks").upsert({playlist_id:playlistId,song_id:songId,sort_order:nextOrder},{onConflict:"playlist_id,song_id"});
    if(error){toast("Could not add song: "+error.message);return;}
    toast("Added to playlist ♡");
  }
  async function savePlaylistTrackOrder(playlistId,orderedIds){
    const updates=await Promise.all(orderedIds.map((songId,index)=>supabaseClient.from("playlist_tracks").update({sort_order:index}).eq("playlist_id",playlistId).eq("song_id",songId)));
    const failed=updates.find(result=>result.error);
    if(failed){toast("Could not save the new order: "+failed.error.message);await openPlaylist(playlistId);return false;}
    if(playQueue.length===orderedIds.length&&orderedIds.every(id=>playQueue.includes(id))){
      playQueue=orderedIds.slice();
      if(currentSongId)queueIndex=playQueue.indexOf(currentSongId);
    }
    toast("Playlist order saved ♡");
    return true;
  }
  function enablePlaylistReordering(container,playlistId){
    let dragged=null;
    const cards=[...container.querySelectorAll(".song-card[data-id]")];
    cards.forEach(card=>{
      card.draggable=true;
      card.style.cursor="grab";
      card.setAttribute("aria-roledescription","Draggable playlist track");
      card.addEventListener("dragstart",event=>{
        if(event.target.closest("button,select,input,a")){event.preventDefault();return;}
        dragged=card;
        card.style.opacity="0.45";
        card.style.cursor="grabbing";
        event.dataTransfer.effectAllowed="move";
        event.dataTransfer.setData("text/plain",card.dataset.id);
      });
      card.addEventListener("dragover",event=>{
        if(!dragged||dragged===card)return;
        event.preventDefault();
        event.dataTransfer.dropEffect="move";
        const rect=card.getBoundingClientRect();
        const insertAfter=event.clientY>rect.top+rect.height/2;
        container.insertBefore(dragged,insertAfter?card.nextSibling:card);
      });
      card.addEventListener("drop",event=>event.preventDefault());
      card.addEventListener("dragend",async()=>{
        if(!dragged)return;
        dragged.style.opacity="";
        dragged.style.cursor="grab";
        dragged=null;
        const orderedIds=[...container.querySelectorAll(".song-card[data-id]")].map(item=>item.dataset.id);
        await savePlaylistTrackOrder(playlistId,orderedIds);
      });
    });
  }
  async function openPlaylist(id){
    currentPlaylistId=id;
    const p=playlists.find(x=>x.id===id);if(!p)return;
    const {data,error}=await supabaseClient.from("playlist_tracks").select("song_id,sort_order").eq("playlist_id",id).order("sort_order",{ascending:true});
    if(error){toast("Could not load playlist tracks. Run the playlist reorder migration SQL.");return;}
    const ids=(data||[]).map(x=>x.song_id);
    const list=ids.map(x=>songs.find(s=>s.id===x)).filter(Boolean);
    const el=$("#playlistList");
    el.innerHTML=`<div class="playlist-detail-head"><button id="backToPlaylists" class="text-btn">← All playlists</button><h3>${escapeHtml(p.name)}</h3><button id="playPlaylist" class="primary">▶ Play playlist</button><button id="repeatPlaylistBtn" class="small-btn repeat-playlist ${repeatPlaylist?"active":""}" type="button" aria-pressed="${repeatPlaylist}">↻ Repeat playlist</button><button id="deletePlaylistBtn" class="small-btn danger" type="button">Delete playlist</button></div><div id="playlistTracks" class="song-grid"></div>`;
    $("#backToPlaylists").onclick=renderPlaylists;
    $("#playPlaylist").onclick=()=>{if(list.length)playSong(list[0].id,list.map(x=>x.id));};
    $("#repeatPlaylistBtn").onclick=()=>{repeatPlaylist=!repeatPlaylist;updatePlaylistRepeatButton();};
    $("#deletePlaylistBtn").onclick=()=>confirmDeletePlaylist(id);
    await renderSongs("#playlistTracks",list);
    enablePlaylistReordering($("#playlistTracks"),id);
  }

  function updatePlaylistRepeatButton(){
    const b=$("#repeatPlaylistBtn");if(!b)return;
    b.classList.toggle("active",repeatPlaylist);b.setAttribute("aria-pressed",String(repeatPlaylist));
  }
  function showConfirmDialog(title,body,confirmLabel,onConfirm){
    const modal=$("#actionModal");
    modal.innerHTML=`<div class="action-modal-backdrop"><section class="action-modal" role="dialog" aria-modal="true" aria-labelledby="actionModalTitle"><h3 id="actionModalTitle">${escapeHtml(title)}</h3><p>${escapeHtml(body)}</p><div class="modal-actions"><button type="button" class="small-btn" id="modalCancel">Cancel</button><button type="button" class="small-btn danger" id="modalConfirm">${escapeHtml(confirmLabel)}</button></div></section></div>`;
    modal.classList.remove("hidden");applyLanguage(language);
    const close=()=>{modal.classList.add("hidden");modal.innerHTML="";};
    $("#modalCancel").onclick=close;
    modal.querySelector(".action-modal-backdrop").addEventListener("click",e=>{if(e.target===e.currentTarget)close();});
    $("#modalConfirm").onclick=async()=>{const b=$("#modalConfirm");b.disabled=true;try{await onConfirm();close();}catch(err){toast("Action failed: "+err.message);b.disabled=false;}};
  }
  async function confirmDeleteSong(id){
    const song=songs.find(x=>x.id===id);if(!song)return;
    showConfirmDialog("Delete song?",`"${song.title}" will be permanently removed from your Music Library and all playlists. This cannot be undone.`,"Delete",async()=>{
      const {error:relErr}=await supabaseClient.from("song_voicebanks").delete().eq("song_id",id);
      if(relErr)throw relErr;
      const {error:trackErr}=await supabaseClient.from("playlist_tracks").delete().eq("song_id",id);
      if(trackErr)throw trackErr;
      const {error}=await supabaseClient.from("songs").delete().eq("id",id);
      if(error)throw error;
      const old=songs.find(x=>x.id===id);
      if(currentSongId===id){audio.pause();audio.removeAttribute("src");currentSongId=null;$("#playerTitle").textContent="Nothing playing yet";$("#playerProducer").textContent="Choose a song to begin";}
      if(old){
        const files=[];
        if(old.audio_path&&old.audio_path.startsWith(`${currentUser.id}/`))files.push({bucket:"meowto-audio",path:old.audio_path});
        if(old.artwork_path&&old.artwork_path.startsWith(`${currentUser.id}/`))files.push({bucket:"meowto-artwork",path:old.artwork_path});
        for(const f of files){const {error:storageError}=await supabaseClient.storage.from(f.bucket).remove([f.path]);if(storageError)console.warn("Storage cleanup:",storageError.message);}
      }
      songs=songs.filter(x=>x.id!==id);playQueue=playQueue.filter(x=>x!==id);await refreshSongViews();
      if(currentPlaylistId)await openPlaylist(currentPlaylistId);
      toast("Song deleted.");
    });
  }
  async function choosePlaylistToRemove(songId){
    if(!playlists.length){toast("You don't have any playlists yet.");return;}
    const modal=$("#actionModal");
    modal.innerHTML=`<div class="action-modal-backdrop"><section class="action-modal" role="dialog" aria-modal="true"><h3>Delete from playlist</h3><p>Choose the playlist to remove this song from. The song stays in your Music Library.</p><div class="playlist-remove-options">${playlists.map(p=>`<button type="button" class="playlist-remove-option" data-remove-from="${p.id}">${escapeHtml(p.name)}</button>`).join("")}</div><div class="modal-actions"><button type="button" class="small-btn" id="modalCancel">Cancel</button></div></section></div>`;
    modal.classList.remove("hidden");applyLanguage(language);
    const close=()=>{modal.classList.add("hidden");modal.innerHTML="";};
    $("#modalCancel").onclick=close;
    modal.querySelectorAll("[data-remove-from]").forEach(b=>b.onclick=async()=>{
      b.disabled=true;
      const {error}=await supabaseClient.from("playlist_tracks").delete().eq("playlist_id",b.dataset.removeFrom).eq("song_id",songId);
      if(error){toast("Could not remove song: "+error.message);b.disabled=false;return;}
      close();toast("Removed from playlist. Song remains in Music Library.");
      if(currentPlaylistId===b.dataset.removeFrom)await openPlaylist(currentPlaylistId);
    });
    modal.querySelector(".action-modal-backdrop").addEventListener("click",e=>{if(e.target===e.currentTarget)close();});
  }
  async function confirmDeletePlaylist(id){
    const playlist=playlists.find(x=>x.id===id);if(!playlist)return;
    showConfirmDialog("Delete playlist?",`"${playlist.name}" and its song links will be deleted. Songs will remain in your Music Library.`,"Delete playlist",async()=>{
      const {error:trackError}=await supabaseClient.from("playlist_tracks").delete().eq("playlist_id",id);
      if(trackError)throw trackError;
      const {error}=await supabaseClient.from("playlists").delete().eq("id",id);
      if(error)throw error;
      playlists=playlists.filter(p=>p.id!==id);
      if(currentPlaylistId===id)currentPlaylistId=null;
      if(playQueue.length&&queueIndex>=0&&repeatPlaylist){repeatPlaylist=false;}
      renderPlaylists();toast("Playlist deleted.");
    });
  }

  async function toggleFavorite(id){
    const song=songs.find(x=>x.id===id);if(!song)return;
    const {error}=await supabaseClient.from("songs").update({is_favorite:!song.is_favorite}).eq("id",id);
    if(error){toast("Could not update favorite: "+error.message);return;}
    song.is_favorite=!song.is_favorite;await refreshSongViews();
  }
  async function refreshSongViews(){
    await renderSongs("#librarySongs",songs);await renderSongs("#favoriteSongs",songs.filter(x=>x.is_favorite));await renderSongs("#homeSongs",songs.slice(0,4));$("#songCount").textContent=`${songs.length} songs`;
  }
  function renderPlaylists(){
    const el=$("#playlistList");
    el.innerHTML=playlists.length?playlists.map(p=>`<button class="list-tile playlist-tile" data-open-playlist="${p.id}"><b>▤ ${escapeHtml(p.name)}</b><small>Open playlist →</small></button>`).join(""):empty("No playlists yet. Create one to get started.");
    el.querySelectorAll("[data-open-playlist]").forEach(b=>b.addEventListener("click",()=>openPlaylist(b.dataset.openPlaylist)));
    applyLanguage(language);
  }
  async function openSongDetail(id){
    const song=songs.find(x=>x.id===id);if(!song)return;currentSongId=id;
    $("#detailTitle").textContent=song.title;$("#detailProducer").textContent=[song.producer||"Unknown producer",song.genre].filter(Boolean).join(" · ");
    $("#watchYoutube").href=song.youtube_url||"#";$("#watchYoutube").style.pointerEvents=song.youtube_url?"auto":"none";$("#watchYoutube").style.opacity=song.youtube_url?"1":".45";
    const art=await signedUrl("meowto-artwork",song.artwork_path);
    $("#detailArtwork").innerHTML=art?`<img src="${art}" alt="${escapeHtml(song.title)} artwork">`:"♫";
    $("#detailPlay").onclick=()=>playSong(id);
    $("#lyricsText").value=song.lyrics||"";lyricsOriginal=song.lyrics||"";
    $("#lyricsText").readOnly=true;$("#lyricsActions").classList.add("hidden");$("#editLyrics").classList.remove("hidden");$("#lyricsMessage").textContent="";
    showPage("song-detail");
  }
  async function saveLyrics(){
    const lyrics=$("#lyricsText").value;
    const {error}=await supabaseClient.from("songs").update({lyrics}).eq("id",currentSongId);
    if(error){toast("Could not save lyrics. Run add-playlist-lyrics.sql first.");return;}
    const song=songs.find(x=>x.id===currentSongId);if(song)song.lyrics=lyrics;
    lyricsOriginal=lyrics;$("#lyricsText").readOnly=true;$("#lyricsActions").classList.add("hidden");$("#editLyrics").classList.remove("hidden");toast("Lyrics saved ♡");
  }
  const translations={vi:{"A tiny home for big sounds":"Ngôi nhà nhỏ cho âm thanh lớn","Keep the melodies you love in one place ♡":"Lưu giữ những giai điệu bạn yêu thích ♡","Create account":"Tạo tài khoản","Email":"Email","Password":"Mật khẩu","Public sign-up • Each account has its own library":"Đăng ký công khai • Mỗi tài khoản có thư viện riêng","MENU":"DANH MỤC","YOUR SPACE":"KHÔNG GIAN CỦA BẠN","Your account":"Tài khoản của bạn","Music collector":"Người sưu tầm nhạc","YOUR PERSONAL MUSIC UNIVERSE":"VŨ TRỤ ÂM NHẠC CỦA BẠN","Signed in":"Đã đăng nhập","✧ welcome to your archive":"✧ chào mừng đến với kho nhạc","Every song has":"Mỗi bài hát đều có","a little":"một chút","story.":"câu chuyện.","Bring all your favorite melodies together in one lovely place.":"Gom mọi giai điệu yêu thích vào một nơi thật xinh.","A LITTLE COLLECTION":"MỘT BỘ SƯU TẬP NHỎ","YOUR SOUND SHELF":"KỆ ÂM NHẠC CỦA BẠN","＋ Add a song":"＋ Thêm bài hát","YOUR CONTROL ROOM":"PHÒNG ĐIỀU KHIỂN","Add new music to your archive.":"Thêm nhạc mới vào kho lưu trữ.","✿ Add a new song":"✿ Thêm bài hát mới","Song title *":"Tên bài hát *","Producer":"Nhà sản xuất","Genre":"Thể loại","YouTube URL":"Đường dẫn YouTube","Description":"Mô tả","Voicebanks used":"Voicebank được sử dụng","Add voicebanks in the Voicebanks section first.":"Hãy thêm voicebank trong mục Voicebanks trước nhé.","Audio file (MP3, WAV, OGG)":"Tệp âm thanh (MP3, WAV, OGG)","Leave empty to keep the current file when editing.":"Để trống nếu muốn giữ tệp hiện tại khi chỉnh sửa.","Artwork image":"Ảnh bìa","Leave empty to keep the current artwork when editing.":"Để trống nếu muốn giữ ảnh bìa hiện tại khi chỉnh sửa.","Upload song ♡":"Tải bài hát lên ♡","Cancel edit":"Hủy chỉnh sửa","Your archive, your rules.":"Kho nhạc của bạn, quy tắc của bạn.","Songs you add are saved to your account. Audio and artwork files are uploaded to Supabase Storage.":"Bài hát bạn thêm sẽ được lưu trong tài khoản. Tệp nhạc và ảnh bìa được tải lên Supabase Storage.","♡ Only upload content you have permission to store and share.":"♡ Chỉ tải lên nội dung bạn có quyền lưu trữ và chia sẻ.","THE ONES YOU LOVE":"NHỮNG BÀI HÁT BẠN YÊU","CURATED BY YOU":"ĐƯỢC BẠN TUYỂN CHỌN","＋ Create":"＋ Tạo","← Back":"← Quay lại","SONG DETAILS":"CHI TIẾT BÀI HÁT","Song title":"Tên bài hát","▶ Play":"▶ Phát","▶ Watch on YouTube":"▶ Xem trên YouTube","SING ALONG":"HÁT CÙNG","PREFERENCES":"TÙY CHỈNH","Choose your preferred website language.":"Chọn ngôn ngữ bạn muốn sử dụng trên website.","The entire interface will use your selected language.":"Toàn bộ giao diện sẽ sử dụng ngôn ngữ bạn chọn.","VOICE COLLECTION":"BỘ SƯU TẬP GIỌNG HÁT","Profile image":"Ảnh hồ sơ","＋ Add":"＋ Thêm","Image preview":"Ảnh xem trước","You can leave the image empty for now.":"Bạn có thể để trống ảnh lúc này.","made with ♡":"được tạo bằng ♡","Nothing playing yet":"Chưa phát bài nào","Choose a song to begin":"Chọn một bài hát để bắt đầu","Home":"Trang chủ","Music Library":"Thư viện nhạc","Dashboard":"Bảng điều khiển","Favorites ♡":"Yêu thích ♡","My Playlists":"Playlist của tôi","Voicebanks":"Voicebank","Language":"Ngôn ngữ","Log out":"Đăng xuất","Music collector":"Người sưu tầm nhạc","Recently added":"Mới thêm gần đây","View all →":"Xem tất cả →","Explore library":"Khám phá thư viện","All the songs in your collection.":"Tất cả bài hát trong bộ sưu tập của bạn.","Add new music to your archive.":"Thêm nhạc mới vào kho lưu trữ.","Song title *":"Tên bài hát *","Producer":"Nhà sản xuất","Genre":"Thể loại","YouTube URL":"Đường dẫn YouTube","Description":"Mô tả","Voicebanks used":"Voicebank được sử dụng","Audio file (MP3, WAV, OGG)":"Tệp âm thanh (MP3, WAV, OGG)","Artwork image":"Ảnh bìa","Upload song ♡":"Tải bài hát lên ♡","Your archive, your rules.":"Kho nhạc của bạn, quy tắc của bạn.","Lyrics":"Lời bài hát","Edit lyrics":"Sửa lời bài hát","Save lyrics":"Lưu lời bài hát","Cancel":"Hủy","Watch on YouTube":"Xem trên YouTube","Add to playlist":"Thêm vào playlist","＋ Add to playlist":"＋ Thêm vào playlist","Nothing playing yet":"Chưa phát bài nào","Choose a song to begin":"Chọn bài hát để bắt đầu","No playlists yet. Create one to get started.":"Chưa có playlist. Hãy tạo playlist đầu tiên nhé.","Open playlist →":"Mở playlist →","▶ Play playlist":"▶ Phát playlist","Choose your preferred website language.":"Chọn ngôn ngữ bạn muốn sử dụng trên website.","The entire interface will use your selected language.":"Toàn bộ giao diện sẽ sử dụng ngôn ngữ bạn chọn."},en:{}};
  Object.assign(translations.vi,{"Delete":"Xóa","Delete from playlist":"Gỡ khỏi playlist","Delete playlist":"Xóa playlist","Repeat playlist":"Lặp playlist","Delete song?":"Xóa bài hát?","This cannot be undone.":"Không thể hoàn tác thao tác này.","Cancel":"Hủy","Choose the playlist to remove this song from. The song stays in your Music Library.":"Chọn playlist muốn gỡ bài hát. Bài hát vẫn được giữ trong Music Library."});
  Object.assign(translations.vi,{"YOUR PERSONAL SPACE":"KHÔNG GIAN CÁ NHÂN","My Account":"Tài khoản của tôi","Manage your profile and account settings.":"Quản lý hồ sơ và cài đặt tài khoản.","Display name":"Tên hiển thị","How should we call you?":"Bạn muốn được gọi là gì?","Change profile picture":"Thay ảnh đại diện","Choose an image up to 5 MB.":"Chọn ảnh tối đa 5 MB.","Save changes ♡":"Lưu thay đổi ♡","Sign out":"Đăng xuất","Log out of your Meowto Music Archive account.":"Đăng xuất khỏi tài khoản Meowto Music Archive.","Your account":"Tài khoản của bạn","← Back":"← Quay lại"});
  function applyLanguage(lang){
    language=lang;localStorage.setItem("meowto-language",lang);document.documentElement.lang=lang;
    const dict=translations[lang]||{}, reverse=Object.fromEntries(Object.entries(translations.vi).map(([en,vi])=>[vi,en]));
    const walker=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);let node;
    while(node=walker.nextNode()){const key=node.nodeValue.trim(),replacement=lang==="vi"?dict[key]:reverse[key];if(replacement)node.nodeValue=node.nodeValue.replace(key,replacement);}
    $$(".language-choice").forEach(b=>b.classList.toggle("selected",b.dataset.language===lang));
  }
  async function renderVoicebanks(){
    const el=$("#voicebankList");
    const query=($("#voicebankSearch")?.value||"").trim().toLowerCase();
    const visible=voicebanks.filter(v=>String(v.name||"").toLowerCase().includes(query));
    if(!voicebanks.length){el.innerHTML=empty("No voicebanks in your collection yet.");return;}
    if(!visible.length){el.innerHTML=empty("No voicebanks match your search.");return;}
    el.innerHTML=visible.map(v=>`<article class="voicebank-card">
      <div class="voicebank-avatar" data-vb-avatar="${v.id}"><span>☁</span></div>
      <div class="voicebank-card-info"><b>${escapeHtml(v.name)}</b><small>Voicebank</small>
        <div class="voicebank-card-actions"><button class="small-btn edit" type="button" data-edit-voicebank="${v.id}">✎ Edit</button><button class="small-btn more" type="button" data-open-voicebank="${v.id}" aria-label="Open voicebank profile">...</button></div>
      </div>
    </article>`).join("");
    for(const v of visible){
      if(v.avatar_path){
        const url=await signedUrl("meowto-artwork",v.avatar_path);
        const avatar=el.querySelector(`[data-vb-avatar="${v.id}"]`);
        if(url&&avatar)avatar.innerHTML=`<img src="${url}" alt="${escapeHtml(v.name)}">`;
      }
    }
    el.querySelectorAll("[data-edit-voicebank]").forEach(b=>b.addEventListener("click",()=>startEditVoicebank(b.dataset.editVoicebank)));
    el.querySelectorAll("[data-open-voicebank]").forEach(b=>b.addEventListener("click",()=>openVoicebankProfile(b.dataset.openVoicebank)));
  }
  async function openVoicebankProfile(id){
    const v=voicebanks.find(x=>x.id===id);if(!v)return;
    activeVoicebankProfileId=id;
    const form=$("#voicebankProfileForm");
    form.elements.namedItem("name").value=v.name||"";
    form.elements.namedItem("age").value=v.age||"";
    form.elements.namedItem("language").value=v.language||"";
    form.elements.namedItem("voice_tone").value=v.voice_tone||"";
    form.elements.namedItem("development_history").value=v.development_history||"";
    $("#voicebankProfileHeading").textContent=v.name||"Voicebank";
    $("#voicebankProfileName").textContent=v.name||"Voicebank";
    $("#voicebankProfileMessage").textContent="";
    const avatar=$("#voicebankProfileAvatar");
    avatar.innerHTML="☁";
    if(v.avatar_path){const url=await signedUrl("meowto-artwork",v.avatar_path);if(url&&activeVoicebankProfileId===id)avatar.innerHTML=`<img src="${url}" alt="${escapeHtml(v.name)}">`;}
    const used=songs.filter(song=>(song.voicebank_ids||[]).includes(id));
    $("#voicebankSongCount").textContent=`${used.length} song${used.length===1?"":"s"}`;
    await renderSongs("#voicebankProfileSongs",used);
    showPage("voicebank-profile");
    window.scrollTo({top:0,behavior:"smooth"});
  }
  function resetVoicebankForm(){
    const form=$("#voicebankForm");form.reset();editingVoicebankId=null;
    $("#voicebankSubmit").textContent="＋ Add";
    $("#cancelVoicebankEdit").classList.add("hidden");
    $("#voicebankPreview").innerHTML="<span>☁</span><small>Image preview</small>";
    $("#voicebankMessage").textContent="You can leave the image empty for now.";
  }
  function startEditVoicebank(id){
    const v=voicebanks.find(x=>x.id===id);if(!v)return;
    editingVoicebankId=id;
    $("#voicebankForm").elements.namedItem("name").value=v.name||"";
    $("#voicebankAvatar").value="";
    $("#voicebankSubmit").textContent="Save changes ♡";
    $("#cancelVoicebankEdit").classList.remove("hidden");
    $("#voicebankMessage").textContent="Choose a new image to replace the current one. Leave empty to keep it.";
    const preview=$("#voicebankPreview");
    if(v.avatar_path){
      signedUrl("meowto-artwork",v.avatar_path).then(url=>{
        if(url)preview.innerHTML=`<img src="${url}" alt="Current image"><small>Current image</small>`;
        else preview.innerHTML="<span>☁</span><small>No preview available</small>";
      });
    }else preview.innerHTML="<span>☁</span><small>No image</small>";
    window.scrollTo({top:0,behavior:"smooth"});
  }
  async function uploadVoicebankAvatar(file){
    if(!file||!file.size)return null;
    if(!file.type.startsWith("image/"))throw new Error("Profile image must be an image file.");
    if(file.size>5*1024*1024)throw new Error("Image is too large. Please choose an image under 5 MB.");
    const path=`${currentUser.id}/voicebanks/${safeName(file)}`;
    const {error}=await supabaseClient.storage.from("meowto-artwork").upload(path,file,{upsert:false,contentType:file.type});
    if(error)throw error;
    return path;
  }
  function renderVoicebankChoices(){
    const el=$("#voicebankChoices");if(!el)return;
    el.innerHTML=voicebanks.length?voicebanks.map(v=>`<label class="voicebank-option"><input type="checkbox" name="voicebank_ids" value="${v.id}"><span>${escapeHtml(v.name)}</span></label>`).join(""):'<span class="muted">No voicebanks yet. Add one in the Voicebanks section first.</span>';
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
    showPage("dashboard");window.scrollTo({top:0,behavior:"smooth"});message($("#uploadMessage"),"Editing song. Leave files empty to keep the current ones.");
  }
  function profileFallback(name=""){
    const clean=String(name||"").trim();
    return clean ? escapeHtml(Array.from(clean)[0].toUpperCase()) : "猫";
  }
  async function renderProfile(user=currentUser){
    if(!user)return;
    const meta=user.user_metadata||{};
    const displayName=(meta.display_name||"").trim()||user.email||"Your account";
    $("#userDisplayName").textContent=displayName;
    $("#userEmail").textContent="Music collector";
    $("#profileHeadingName").textContent=displayName;
    $("#profileEmail").textContent=user.email||"";
    $("#displayNameInput").value=meta.display_name||"";
    const fallback=profileFallback(meta.display_name||user.email);
    $("#sidebarAvatar").innerHTML=fallback;
    $("#profileAvatarPreview").innerHTML=fallback;
    if(meta.avatar_path){
      const url=await signedUrl("meowto-artwork",meta.avatar_path);
      if(url){
        $("#sidebarAvatar").innerHTML=`<img src="${url}" alt="Profile avatar">`;
        $("#profileAvatarPreview").innerHTML=`<img src="${url}" alt="Profile avatar">`;
      }
    }
    $("#topEmail").textContent=user.email||"Signed in";
  }
  async function saveProfile(e){
    e.preventDefault();
    const btn=$("#saveProfileBtn"),name=$("#displayNameInput").value.trim(),file=$("#profileAvatarInput").files?.[0];
    if(!name){message($("#profileMessage"),"Please enter a display name.",true);return;}
    if(name.length>40){message($("#profileMessage"),"Display name must be 40 characters or fewer.",true);return;}
    if(file&&(!file.type.startsWith("image/")||file.size>5*1024*1024)){message($("#profileMessage"),"Choose an image file up to 5 MB.",true);return;}
    btn.disabled=true;message($("#profileMessage"),"Saving your profile...");
    try{
      let avatarPath=currentUser.user_metadata?.avatar_path||null;
      if(file&&file.size){
        avatarPath=`${currentUser.id}/profile/${safeName(file)}`;
        const {error:uploadError}=await supabaseClient.storage.from("meowto-artwork").upload(avatarPath,file,{upsert:false,contentType:file.type});
        if(uploadError)throw uploadError;
      }
      const {data,error}=await supabaseClient.auth.updateUser({data:{display_name:name,avatar_path:avatarPath}});
      if(error)throw error;
      currentUser=data.user||currentUser;
      $("#profileAvatarInput").value="";
      await renderProfile(currentUser);
      message($("#profileMessage"),"Profile saved successfully ♡");
      toast("Profile updated ♡");
    }catch(err){message($("#profileMessage"),"Could not save profile: "+err.message,true);}
    finally{btn.disabled=false;}
  }
  async function enterApp(user){
    currentUser=user;$("#authView").classList.add("hidden");$("#appView").classList.remove("hidden");
    await renderProfile(user);
    await loadAll();showPage("home");
  }
  function init(){
    const authHash=new URLSearchParams(window.location.hash.replace(/^#/, ""));
    const authError=authHash.get("error_code")||authHash.get("error");
    if(authError){
      const expired=authError==="otp_expired"||authHash.get("error_description")?.toLowerCase().includes("expired");
      history.replaceState(null,document.title,window.location.pathname+window.location.search);
      $("#appView").classList.add("hidden");
      $("#authView").classList.remove("hidden");
      $("#authMessage").textContent=expired
        ?"This email confirmation link has expired. Please request a new confirmation email, then open the newest link."
        :"Sign-in link could not be verified. Please sign in again or request a new confirmation email.";
      $("#authMessage").style.color="#bd5d75";
    }
    if(!window.supabase||!window.MEOWTO_SUPABASE_URL||!window.MEOWTO_SUPABASE_KEY){$("#authMessage").textContent="Supabase configuration is missing in config.js.";return;}
    supabaseClient=window.supabase.createClient(window.MEOWTO_SUPABASE_URL,window.MEOWTO_SUPABASE_KEY);
    $$('[data-auth-mode]').forEach(b=>b.addEventListener("click",()=>{authMode=b.dataset.authMode;$$('[data-auth-mode]').forEach(x=>x.classList.toggle("active",x===b));$("#authSubmit").textContent=authMode==="login"?"Sign in":"Create account";$("#authPassword").autocomplete=authMode==="login"?"current-password":"new-password";$("#authMessage").textContent="";}));
    $("#authForm").addEventListener("submit",async e=>{
      e.preventDefault();const email=$("#authEmail").value.trim(),password=$("#authPassword").value;const btn=$("#authSubmit");btn.disabled=true;btn.textContent="Working...";
      const result=authMode==="login"?await supabaseClient.auth.signInWithPassword({email,password}):await supabaseClient.auth.signUp({email,password});
      btn.disabled=false;btn.textContent=authMode==="login"?"Sign in":"Create account";
      if(result.error){message($("#authMessage"),result.error.message,true);return;}
      if(authMode==="signup"&&!result.data.session){message($("#authMessage"),"Account created! Check your email to confirm your address.");return;}
      if(result.data.user)await enterApp(result.data.user);
    });
    supabaseClient.auth.onAuthStateChange(async(_event,session)=>{if(session?.user&&!currentUser)await enterApp(session.user);if(!session){currentUser=null;$("#appView").classList.add("hidden");$("#authView").classList.remove("hidden");}});
    supabaseClient.auth.getSession().then(({data})=>{if(data.session&&!currentUser)enterApp(data.session.user);});
    $$(".nav-item").forEach(b=>b.addEventListener("click",()=>showPage(b.dataset.page)));
    $$(".theme-choice").forEach(b=>b.addEventListener("click",()=>{localStorage.setItem("meowto-theme",b.dataset.theme);applyTheme(b.dataset.theme);}));
    applyTheme();
    $$('[data-go]').forEach(b=>b.addEventListener("click",()=>showPage(b.dataset.go)));
    $("#accountBtn").addEventListener("click",()=>{renderProfile();showPage("account");});
    $("#profileForm").addEventListener("submit",saveProfile);
    $("#profileAvatarInput").addEventListener("change",e=>{
      const file=e.target.files?.[0];if(!file)return;
      if(!file.type.startsWith("image/")||file.size>5*1024*1024){toast("Choose an image file up to 5 MB.");e.target.value="";return;}
      const reader=new FileReader();reader.onload=()=>$("#profileAvatarPreview").innerHTML=`<img src="${reader.result}" alt="Profile preview">`;reader.readAsDataURL(file);
    });
    $("#logoutBtn").addEventListener("click",async()=>{const {error}=await supabaseClient.auth.signOut();if(error)toast("Could not log out: "+error.message);});
    audio.addEventListener("ended",nextInQueue);
    $("#repeatBtn").addEventListener("click",()=>{repeatCurrent=!repeatCurrent;$("#repeatBtn").classList.toggle("active",repeatCurrent);$("#repeatBtn").setAttribute("aria-pressed",String(repeatCurrent));$("#repeatBtn").title=repeatCurrent?"Repeat is on":"Repeat this song";});
    $("#backFromSong").addEventListener("click",()=>showPage("library"));
    $("#editLyrics").addEventListener("click",()=>{$("#lyricsText").readOnly=false;$("#lyricsActions").classList.remove("hidden");$("#editLyrics").classList.add("hidden");$("#lyricsText").focus();});
    $("#saveLyrics").addEventListener("click",saveLyrics);
    $("#cancelLyrics").addEventListener("click",()=>{$("#lyricsText").value=lyricsOriginal;$("#lyricsText").readOnly=true;$("#lyricsActions").classList.add("hidden");$("#editLyrics").classList.remove("hidden");});
    $$(".language-choice").forEach(b=>b.addEventListener("click",()=>applyLanguage(b.dataset.language)));
    applyLanguage(language);
    $("#searchInput").addEventListener("input",e=>{const q=e.target.value.toLowerCase();renderSongs("#librarySongs",songs.filter(s=>[s.title,s.producer,s.genre,...voicebankNames(s)].some(v=>(v||"").toLowerCase().includes(q))));});
    $("#cancelEdit").addEventListener("click",resetSongForm);
    $("#songForm").addEventListener("submit",async e=>{
      e.preventDefault();const form=e.currentTarget,fd=new FormData(form),btn=$("#songSubmit"),wasEditing=!!editingSongId;btn.disabled=true;message($("#uploadMessage"),wasEditing?"Saving changes...":"Uploading...");
      try{
        const audioPath=await uploadFile("meowto-audio",fd.get("audio"));
        const artworkPath=await uploadFile("meowto-artwork",fd.get("artwork"));
        const payload={title:fd.get("title").trim(),producer:fd.get("producer").trim()||null,genre:fd.get("genre").trim()||null,youtube_url:fd.get("youtube_url").trim()||null,description:fd.get("description").trim()||null};
        if(audioPath)payload.audio_path=audioPath;if(artworkPath)payload.artwork_path=artworkPath;
        let songId=editingSongId;
        if(editingSongId){const {error}=await supabaseClient.from("songs").update(payload).eq("id",editingSongId);if(error)throw error;}
        else{payload.user_id=currentUser.id;const {data,error}=await supabaseClient.from("songs").insert(payload).select("id").single();if(error)throw error;songId=data.id;}
        await saveSongVoicebanks(songId,selectedVoicebankIds());
        await loadAll();resetSongForm();showPage("library");toast(wasEditing?"Song updated ♡":"Song added ♡");
      }catch(err){message($("#uploadMessage"),"Error: "+err.message,true);}finally{btn.disabled=false;}
    });
    $("#playlistForm").addEventListener("submit",async e=>{e.preventDefault();const form=e.currentTarget,name=new FormData(form).get("name").trim();const {error}=await supabaseClient.from("playlists").insert({user_id:currentUser.id,name});if(error){toast(error.message);return;}form.reset();const {data}=await supabaseClient.from("playlists").select("*").order("sort_order");playlists=data||[];renderPlaylists();toast("Playlist created ♡");});
    $("#voicebankSearch").addEventListener("input",()=>renderVoicebanks());
    $("#backToVoicebanks").addEventListener("click",()=>showPage("voicebanks"));
    $("#voicebankProfileForm").addEventListener("submit",async e=>{
      e.preventDefault();
      const id=activeVoicebankProfileId,v=voicebanks.find(x=>x.id===id);if(!v)return;
      const fd=new FormData(e.currentTarget),btn=$("#saveVoicebankProfile");
      const payload={
        name:String(fd.get("name")||"").trim(),
        age:String(fd.get("age")||"").trim()||null,
        language:String(fd.get("language")||"").trim()||null,
        voice_tone:String(fd.get("voice_tone")||"").trim()||null,
        development_history:String(fd.get("development_history")||"").trim()||null
      };
      btn.disabled=true;message($("#voicebankProfileMessage"),"Saving profile...");
      try{
        const {error}=await supabaseClient.from("voicebanks").update(payload).eq("id",id);
        if(error)throw error;
        Object.assign(v,payload);
        $("#voicebankProfileHeading").textContent=v.name;
        $("#voicebankProfileName").textContent=v.name;
        await renderVoicebanks();renderVoicebankChoices();
        toast("Voicebank profile saved ♡");
        message($("#voicebankProfileMessage"),"Saved successfully ♡");
      }catch(err){message($("#voicebankProfileMessage"),"Error: "+err.message,true);}
      finally{btn.disabled=false;}
    });
    $("#voicebankAvatar").addEventListener("change",e=>{
      const file=e.target.files?.[0],preview=$("#voicebankPreview");
      if(!file){preview.innerHTML="<span>☁</span><small>Image preview</small>";return;}
      if(!file.type.startsWith("image/")){toast("Please choose an image file.");e.target.value="";return;}
      if(file.size>5*1024*1024){toast("Images must be 5 MB or smaller.");e.target.value="";return;}
      const reader=new FileReader();
      reader.onload=()=>preview.innerHTML=`<img src="${reader.result}" alt="Image preview"><small>Image preview</small>`;
      reader.readAsDataURL(file);
    });
    $("#cancelVoicebankEdit").addEventListener("click",resetVoicebankForm);
    $("#voicebankForm").addEventListener("submit",async e=>{
      e.preventDefault();
      const form=e.currentTarget,fd=new FormData(form),name=String(fd.get("name")||"").trim();
      const file=fd.get("avatar"),btn=$("#voicebankSubmit");
      btn.disabled=true;message($("#voicebankMessage"),editingVoicebankId?"Saving changes...":"Adding voicebank...");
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
        toast("Voicebank saved ♡");
      }catch(err){message($("#voicebankMessage"),"Error: "+err.message,true);}
      finally{btn.disabled=false;}
    });
  }

  // Home banner slideshow: public images in the shared Supabase bucket.
  function initHeroSlideshow(){
    const hero=document.getElementById("homeHero");
    const dots=document.getElementById("heroDots");
    if(!hero||!dots||hero.dataset.slideshowReady)return;
    hero.dataset.slideshowReady="true";
    const images=[
      "https://ahiyqwnmmdrkqfckxtkf.supabase.co/storage/v1/object/public/meowto-banners1/Candy%20Kawaii%20Citrus%20Dance.png",
      "https://ahiyqwnmmdrkqfckxtkf.supabase.co/storage/v1/object/public/meowto-banners1/Minty%20Kawaii%20Space%20Adventure.png",
      "https://ahiyqwnmmdrkqfckxtkf.supabase.co/storage/v1/object/public/meowto-banners1/Orange-Haired%20Anime%20Girl%20Portrait.png",
      "https://ahiyqwnmmdrkqfckxtkf.supabase.co/storage/v1/object/public/meowto-banners1/Pastel%20Angelic%20Bouquet%20Panorama.png",
      "https://ahiyqwnmmdrkqfckxtkf.supabase.co/storage/v1/object/public/meowto-banners1/Pastel%20Aqua%20Chibi%20Idol%20and%20Mascots.png",
      "https://ahiyqwnmmdrkqfckxtkf.supabase.co/storage/v1/object/public/meowto-banners1/Pastel%20Macaron%20Pop%20Idol%20Banner.png",
      "https://ahiyqwnmmdrkqfckxtkf.supabase.co/storage/v1/object/public/meowto-banners1/Sleepy%20Violet%20Anime%20Girl%20with%20Cat%20Doodles.png",
      "https://ahiyqwnmmdrkqfckxtkf.supabase.co/storage/v1/object/public/meowto-banners1/Teto%20bannerrr.png"
    ];
    let current=0,timer=null;
    images.forEach((url)=>{const img=new Image();img.src=url;});
    dots.innerHTML=images.map((_,i)=>`<button class="hero-dot${i===0?" active":""}" type="button" aria-label="Show banner ${i+1}" data-index="${i}"></button>`).join("");
    const dotButtons=[...dots.querySelectorAll(".hero-dot")];
    function show(index){current=(index+images.length)%images.length;hero.style.backgroundImage=`url("${images[current]}")`;dotButtons.forEach((b,i)=>{b.classList.toggle("active",i===current);b.setAttribute("aria-current",i===current?"true":"false");});}
    function restart(){clearInterval(timer);timer=setInterval(()=>show(current+1),5000);}
    document.getElementById("heroPrev")?.addEventListener("click",()=>{show(current-1);restart();});
    document.getElementById("heroNext")?.addEventListener("click",()=>{show(current+1);restart();});
    dots.addEventListener("click",e=>{const button=e.target.closest("[data-index]");if(!button)return;show(Number(button.dataset.index));restart();});
    hero.addEventListener("mouseenter",()=>clearInterval(timer));
    hero.addEventListener("mouseleave",restart);
    show(0);restart();
  }

  document.addEventListener("DOMContentLoaded",()=>{init();initHeroSlideshow();});
})();
