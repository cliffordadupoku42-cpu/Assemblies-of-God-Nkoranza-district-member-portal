// Supabase browser configuration: use only the Project URL and anon/public key.
// Never place a Supabase service-role key in this file.
const SUPABASE_URL =  "https://agkwiiikarmebkixqhmh.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_d_7m_rIu_3BrpGTt_DOf9g_EjLYazMo";
const configured = !SUPABASE_URL.startsWith("YOUR_") && !SUPABASE_ANON_KEY.startsWith("YOUR_");
const db = configured && window.supabase ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY) : null;
const regions = ["Ahafo","Ashanti","Bono","Bono East","Central","Eastern","Greater Accra","North East","Northern","Oti","Savannah","Upper East","Upper West","Volta","Western","Western North"];
const $ = s => document.querySelector(s);
const escapeHTML = value => String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const show = el => el.classList.remove("hidden");
const hide = el => el.classList.add("hidden");
const setMessage = (selector, message, isError=false) => { const el=$(selector); if(el){el.textContent=message;el.classList.toggle("error",isError);} };
const regionSelect = document.querySelector('select[name="region"]');
regions.forEach(r => regionSelect.add(new Option(r,r)));
regionSelect.value = "Bono East";
let currentUser = null;
let currentProfile = null;

function setupMessage(){return "The portal is not connected to Supabase yet. Ask the portal administrator to complete the setup steps in README.md."}
function formatDate(value){return value ? new Date(value).toLocaleDateString() : "—"}
function statusPill(value){return `<span class="status status-${escapeHTML(value)}">${escapeHTML(String(value||"").replaceAll("_"," "))}</span>`}
function panel(title, body, extra=""){return `<section class="panel-lite ${extra}"><h3>${title}</h3>${body}</section>`}
function openLogin(){show($("#loginModal"))}
$("#loginOpen").onclick = $("#supportLogin").onclick = openLogin;
$("#loginClose").onclick = () => hide($("#loginModal"));
$("#loginModal").addEventListener("click",e=>{if(e.target===$("#loginModal"))hide($("#loginModal"))});

$("#applicationForm").addEventListener("submit", async e=>{
  e.preventDefault();
  if(!db){setMessage("#applicationMessage",setupMessage(),true);return}
  const values=Object.fromEntries(new FormData(e.target));
  const payload={full_name:values.full_name.trim(),email:values.email.trim().toLowerCase(),phone:values.phone.trim(),church_name:values.church_name.trim(),region:values.region,district:values.district?.trim()||null,media_area:values.membership_category,department:values.department,motivation:(values.motivation||"").trim()};
  const {error}=await db.from("applications").insert(payload);
  if(error){setMessage("#applicationMessage",error.message,true);return}
  e.target.reset();setMessage("#applicationMessage","Application received. It is pending review by the District Administrator. Submission does not create an account or grant leadership access.");
});

$("#loginForm").addEventListener("submit",async e=>{
  e.preventDefault();
  if(!db){setMessage("#loginMessage",setupMessage(),true);return}
  const values=Object.fromEntries(new FormData(e.target));
  const {error}=await db.auth.signInWithPassword({email:values.email.trim(),password:values.password});
  if(error){setMessage("#loginMessage",error.message,true);return}
  hide($("#loginModal"));await loadDashboard();
});
$("#logout").onclick=async()=>{if(db)await db.auth.signOut();currentUser=null;currentProfile=null;hide($("#account"));show($("#loginOpen"));$("#dashboardContent").innerHTML="";};

async function loadProfile(){
  const {data,error}=await db.from("profiles").select("id,full_name,email,phone,church_name,region,district_scope,role,church_scope,region_scope,department,is_department_head").eq("id",currentUser.id).maybeSingle();
  if(error)throw error;
  currentProfile=data;
  return data;
}
async function loadDashboard(){
  if(!db)return;
  const {data:{user},error:userError}=await db.auth.getUser();
  if(userError||!user)return;
  currentUser=user;
  let profile;
  try{profile=await loadProfile()}catch(err){$("#accountHint").textContent="Your profile could not be loaded: "+err.message;show($("#account"));return}
  if(!profile){$("#accountHint").textContent="Your account profile is not ready. Contact the District Administrator.";show($("#account"));return}
  hide($("#loginOpen"));show($("#account"));
  const role=profile.role||"member";
  $("#dashTitle").textContent=role==="national_admin"?"District Administrator Workspace":role==="executive"?"Executive Workspace":"Member Dashboard";
  $("#accountHint").textContent=`${profile.church_name||"Church not assigned"} • ${profile.region||"Region not assigned"} • ${role.replaceAll("_"," ")}`;
  await renderDashboard(role);
}
async function renderDashboard(role){
  const host=$("#dashboardContent");
  host.innerHTML=`
    <div class="dashboard-grid">
      <div class="dashboard-main">
        <div id="membershipCardArea"></div>
        <div id="supportArea"></div>
        <div id="trainingArea"></div>
        <div id="announcementsArea"></div>
        <div id="departmentArea"></div>
      </div>
      <aside class="dashboard-side">
        <div id="directoryArea"></div>
        ${role==="national_admin"?'<div id="adminArea"></div>':""}
        ${role==="executive"?"<div id='scopeArea'></div>":""}
      </aside>
    </div>`;
  await Promise.all([loadMembershipCard(),loadSupport(),loadTraining(true),loadAnnouncements(true),loadDirectory()]);
  if(role==="national_admin")await loadAdminWorkspace();
  if(currentProfile.is_department_head)await loadDepartmentWorkspace();
  if(role==="executive")$("#scopeArea").innerHTML=panel("Your assigned scope",`<p><b>Region:</b> ${escapeHTML(currentProfile.region_scope||"Not assigned")}</p><p><b>Church:</b> ${escapeHTML(currentProfile.church_scope||"Not assigned")}</p><p><b>District:</b> ${escapeHTML(currentProfile.district_scope||"Not assigned")}</p><p class="muted">Your account can handle support within its assigned scope. Application approvals and executive role assignments are reserved for the District Administrator.</p>`);
}


const CHURCH_DEPARTMENTS = ["Pastoral / Leadership","Men’s Ministry","Women’s Ministry","Youth Ministry","Children’s Ministry","Sunday School","Worship / Music","Prayer Ministry","Evangelism","Missions","Ushering","Protocol","Media / Technical","Welfare","Discipleship","Not yet assigned"];
function departmentOptions(){return CHURCH_DEPARTMENTS.map(d=>`<option value="${escapeHTML(d)}">${escapeHTML(d)}</option>`).join("")}
async function loadDepartmentWorkspace(){
  const host=$("#departmentArea");if(!host||!currentProfile.is_department_head||!currentProfile.department)return;
  const {data,error}=await db.from("profiles").select("full_name,email,phone,church_name,department").eq("department",currentProfile.department).order("full_name");
  const list=error?`<p class="error">${escapeHTML(error.message)}</p>`:(data||[]).map(m=>`<article class="directory-person"><b>${escapeHTML(m.full_name||"Member")}</b><small>${escapeHTML(m.email||"")} • ${escapeHTML(m.phone||"")} • ${escapeHTML(m.church_name||"")}</small></article>`).join("")||"<p class=muted>No registered members are assigned to this department yet.</p>";
  host.innerHTML=panel(`Department Head Workspace — ${escapeHTML(currentProfile.department)}`,`<p class="muted">Member list for your assigned department.</p><div class="directory-list">${list}</div>`);
}

async function loadMembershipCard(){
  const host=$("#membershipCardArea");if(!host)return;
  const {data,error}=await db.from("membership_cards").select("card_number,issued_at,expires_at,active").eq("user_id",currentUser.id).maybeSingle();
  if(error){host.innerHTML=panel("Digital membership card",`<p class="muted">Card information is not available yet. ${escapeHTML(error.message)}</p>`);return}
  if(!data){host.innerHTML=panel("Digital membership card",'<p>Your membership card will appear here after your application is approved, your member account is created and the District Administrator issues your card.</p>');return}
  host.innerHTML=`<section class="member-card"><div class="member-card-top"><span>ASSEMBLIES OF GOD GHANA</span><b>DISTRICT CHURCH</b></div><div class="member-card-body"><div class="member-initial">${escapeHTML((currentProfile.full_name||"M").trim().charAt(0).toUpperCase())}</div><div><small>MEMBER NAME</small><h3>${escapeHTML(currentProfile.full_name||"Member")}</h3><small>MEMBERSHIP NUMBER</small><strong>${escapeHTML(data.card_number)}</strong></div></div><div class="member-card-foot"><span>${escapeHTML(currentProfile.church_name||"")}</span><span>${data.active?"ACTIVE":"INACTIVE"}</span></div></section>`;
}
async function loadSupport(){
  const host=$("#supportArea");if(!host)return;
  const {data:tickets,error}=await db.from("support_tickets").select("id,category,subject,message,status,created_at").order("created_at",{ascending:false});
  const canManage=currentProfile.role==="executive"||currentProfile.role==="national_admin";
  const rows=error?`<p class="error">${escapeHTML(error.message)}</p>`:(tickets||[]).map(t=>`<article class="ticket-item"><div class="inline-between"><b>${escapeHTML(t.subject)}</b>${statusPill(t.status)}</div><small>${escapeHTML(t.category)} • ${formatDate(t.created_at)}</small><p>${escapeHTML(t.message)}</p><div class="action-row"><button class="text-button" data-ticket="${escapeHTML(t.id)}">Open conversation</button>${canManage?`<select aria-label="Update ticket status" data-ticket-status="${escapeHTML(t.id)}"><option value="submitted" ${t.status==="submitted"?"selected":""}>Submitted</option><option value="in_progress" ${t.status==="in_progress"?"selected":""}>In progress</option><option value="awaiting_member" ${t.status==="awaiting_member"?"selected":""}>Awaiting member</option><option value="resolved" ${t.status==="resolved"?"selected":""}>Resolved</option></select>`:""}</div></article>`).join("")||'<p class="muted">No support requests yet.</p>';
  host.innerHTML=panel("Member Support Centre",`<form id="ticketForm" class="compact-form"><div class="field-grid"><label>Category<select name="category"><option>Account access</option><option>Training</option><option>Equipment / technical</option><option>Membership</option><option>Other</option></select></label><label>Subject<input name="subject" required maxlength="160"></label></div><label>Message<textarea name="message" rows="3" required maxlength="3000"></textarea></label><button class="btn btn-red">Send support request</button><p id="ticketMsg" class="message"></p></form><div class="ticket-list">${rows}</div><div id="ticketConversation"></div>`);
  $("#ticketForm").onsubmit=async ev=>{
    ev.preventDefault();const v=Object.fromEntries(new FormData(ev.target));
    const {error}=await db.from("support_tickets").insert({member_id:currentUser.id,category:v.category,subject:v.subject.trim(),message:v.message.trim(),church_name:currentProfile.church_name,region:currentProfile.region});
    setMessage("#ticketMsg",error?error.message:"Support request submitted.",!!error);if(!error)await loadSupport();
  };
  host.querySelectorAll("[data-ticket]").forEach(btn=>btn.addEventListener("click",()=>loadConversation(btn.dataset.ticket)));
  host.querySelectorAll("[data-ticket-status]").forEach(select=>select.addEventListener("change",()=>updateTicketStatus(select.dataset.ticketStatus,select.value)));
}
async function updateTicketStatus(ticketId,status){
  const {error}=await db.from("support_tickets").update({status,updated_at:new Date().toISOString()}).eq("id",ticketId);
  if(error){alert("Ticket status could not be updated: "+error.message);return}
  await loadSupport();
}
async function loadConversation(ticketId){
  const host=$("#ticketConversation");host.innerHTML="<p>Loading conversation…</p>";
  const {data:messages,error}=await db.from("ticket_messages").select("id,sender_id,message,created_at").eq("ticket_id",ticketId).order("created_at");
  if(error){host.innerHTML=`<p class="error">${escapeHTML(error.message)}</p>`;return}
  host.innerHTML=`<div class="conversation"><h4>Support conversation</h4>${(messages||[]).map(m=>`<p class="chat-message"><b>${m.sender_id===currentUser.id?"You":"Support team"}</b><br>${escapeHTML(m.message)}<small>${formatDate(m.created_at)}</small></p>`).join("")||"<p class='muted'>No replies yet. Your original request is visible above.</p>"}<form id="replyForm"><label>Reply<textarea name="message" required maxlength="3000" rows="2"></textarea></label><button class="btn btn-outline">Send reply</button><p id="replyMsg" class="message"></p></form></div>`;
  $("#replyForm").onsubmit=async e=>{e.preventDefault();const message=new FormData(e.target).get("message").trim();const {error}=await db.from("ticket_messages").insert({ticket_id:ticketId,sender_id:currentUser.id,message});setMessage("#replyMsg",error?error.message:"Reply sent.",!!error);if(!error)await loadConversation(ticketId)};
}
async function loadTraining(privateView=false){
  const host=$(privateView?"#trainingArea":"#publicTraining");if(!host)return;
  const query=db.from("training_resources").select("id,title,description,category,resource_url,created_at").eq("published",true).order("created_at",{ascending:false});
  const {data,error}=await query;
  const cards=error?`<p class="muted">${privateView?"Training resources are not available yet.": "Training resources will be published here."}</p>`:(data||[]).map(r=>`<article class="resource-card"><small>${escapeHTML(r.category||"Training")}</small><h4>${escapeHTML(r.title)}</h4><p>${escapeHTML(r.description||"")}</p>${r.resource_url?`<a class="text-link" href="${escapeHTML(r.resource_url)}" target="_blank" rel="noopener noreferrer">Open resource ↗</a>`:""}</article>`).join("")||'<p class="muted">No training resources have been published yet.</p>';
  host.innerHTML=privateView?panel("Church Resources",`<div class="resource-grid">${cards}</div>`):cards;
}
async function loadAnnouncements(privateView=false){
  const host=$(privateView?"#announcementsArea":"#publicAnnouncements");if(!host)return;
  const {data,error}=await db.from("announcements").select("id,title,body,audience,region,department,created_at").eq("published",true).order("created_at",{ascending:false});
  const cards=error?'<p class="muted">Announcements are temporarily unavailable.</p>':(data||[]).map(a=>`<article class="resource-card"><small>${escapeHTML(a.department ? `Department: ${a.department}` : (a.region||"Nkoranza District"))} • ${formatDate(a.created_at)}</small><h4>${escapeHTML(a.title)}</h4><p>${escapeHTML(a.body)}</p></article>`).join("")||'<p class="muted">No announcements have been published yet.</p>';
  host.innerHTML=privateView?panel("Announcements",`<div class="resource-grid">${cards}</div>`):cards;
}
async function loadDirectory(){
  const host=$("#directoryArea");if(!host)return;
  const {data,error}=await db.from("executive_directory").select("display_name,official_title,church_name,region").order("region");
  const list=error?'<p class="muted">Directory is not available.</p>':(data||[]).map(p=>`<p class="directory-person"><b>${escapeHTML(p.display_name)}</b><small>${escapeHTML(p.official_title||"Executive")} • ${escapeHTML(p.church_name||"")} ${escapeHTML(p.region||"")}</small></p>`).join("")||'<p class="muted">No directory entries have been published.</p>';
  host.innerHTML=panel("Executive Directory",list);
}
async function loadAdminWorkspace(){
  const host=$("#adminArea");if(!host)return;
  host.innerHTML=panel("National administration",'<p>Loading applications and management tools…</p>');
  const [appsResult,profilesResult,unitsResult]=await Promise.all([
    db.from("applications").select("id,full_name,email,phone,church_name,region,district,media_area,department,motivation,status,created_at").order("created_at",{ascending:false}),
    db.from("profiles").select("id,full_name,email,role,church_name,region,church_scope,region_scope,district_scope,department,is_department_head").order("full_name"),
    db.from("org_units").select("id,region,district,church_name,executive_user_id").order("region")
  ]);
  const apps=appsResult.data||[], people=profilesResult.data||[], units=unitsResult.data||[];
  const appHTML=appsResult.error?`<p class="error">${escapeHTML(appsResult.error.message)}</p>`:apps.map(a=>`<article class="application-item"><div class="inline-between"><b>${escapeHTML(a.full_name)}</b>${statusPill(a.status)}</div><small>${escapeHTML(a.email)} • ${escapeHTML(a.phone)}</small><p>${escapeHTML(a.church_name)} • ${escapeHTML(a.district||"Nkoranza District")} • ${escapeHTML(a.region)}</p><p><b>Membership category:</b> ${escapeHTML(a.media_area)}</p><p><b>Church department:</b> ${escapeHTML(a.department||"Not specified")}</p><p>${escapeHTML(a.motivation)}</p>${a.status==="pending"?`<div class="action-row"><button class="btn btn-red" data-approve="${escapeHTML(a.id)}">Approve application</button><button class="btn btn-outline" data-reject="${escapeHTML(a.id)}">Reject</button></div>`:""}${a.status==="approved"?`<button class="btn btn-outline" data-card-email="${escapeHTML(a.email)}">Issue digital card (after account creation)</button>`:""}</article>`).join("")||'<p class="muted">No applications have been submitted.</p>';
  const options=people.map(p=>`<option value="${escapeHTML(p.id)}">${escapeHTML(p.full_name||p.email||p.id)} — ${escapeHTML(p.role)}</option>`).join("");
  const peopleHTML=profilesResult.error?`<p class="error">${escapeHTML(profilesResult.error.message)}</p>`:people.map(p=>`<div class="directory-person"><b>${escapeHTML(p.full_name||"Member")}</b><small>${escapeHTML(p.email||"")} • ${escapeHTML(p.role)} • ${escapeHTML(p.region_scope||p.region||"No region scope")}</small></div>`).join("")||'<p class="muted">No member profiles found.</p>';
  const unitHTML=unitsResult.error?`<p class="error">${escapeHTML(unitsResult.error.message)}</p>`:units.map(u=>`<p class="directory-person"><b>${escapeHTML(u.church_name)}</b><small>${escapeHTML(u.district)} • ${escapeHTML(u.region)}</small></p>`).join("")||'<p class="muted">No district or church records yet.</p>';
  host.innerHTML=`
  <section class="panel-lite"><h3>Application review</h3><p class="muted">Only the District Administrator can approve or reject applications. Executives cannot approve applications or grant roles.</p>${appHTML}</section>
  <section class="panel-lite"><h3>Member and executive access</h3><p class="muted">Select an existing account. Assign executive access only after personally approving the person's application and confirming their official email.</p><form id="roleForm"><label>Account<select name="user_id" required><option value="">Choose account</option>${options}</select></label><div class="field-grid"><label>Role<select name="role"><option value="member">Member</option><option value="executive">Executive</option></select></label><label>Region scope<select name="region_scope"><option value="">No region scope</option>${regions.map(r=>`<option>${r}</option>`).join("")}</select></label><label>Church scope<input name="church_scope" placeholder="Exact church name"></label><label>District scope<input name="district_scope" placeholder="District name"></label></div><button class="btn btn-red">Save access assignment</button><p id="roleMsg" class="message"></p></form><div class="directory-list">${peopleHTML}</div></section>
  <section class="panel-lite"><h3>District, congregation and church management</h3><form id="unitForm"><div class="field-grid"><label>Region<select name="region" required>${regions.map(r=>`<option>${r}</option>`).join("")}</select></label><label>District<input name="district" required maxlength="120"></label><label>Church name<input name="church_name" required maxlength="150"></label><label>Assigned executive account<select name="executive_user_id"><option value="">Not assigned</option>${options}</select></label></div><button class="btn btn-red">Add / update church unit</button><p id="unitMsg" class="message"></p></form>${unitHTML}</section>
  <section class="panel-lite"><h3>Department heads and assignments</h3><p class="muted">Assign a department to a registered account and designate its department head. Only the District Administrator can make these assignments.</p><form id="departmentHeadForm"><label>Account<select name="user_id" required><option value="">Choose account</option>${options}</select></label><div class="field-grid"><label>Department<select name="department" required><option value="">Choose department</option>${departmentOptions()}</select></label><label>Department head<select name="is_department_head"><option value="false">Regular department member</option><option value="true">Department head</option></select></label></div><button class="btn btn-red">Save department assignment</button><p id="departmentHeadMsg" class="message"></p></form><div class="directory-list">${people.filter(p=>p.department).map(p=>`<p class="directory-person"><b>${escapeHTML(p.full_name||p.email||"Member")}</b><small>${escapeHTML(p.department)}${p.is_department_head?" • Department Head":""}</small></p>`).join("")||"<p class=muted>No department assignments yet.</p>"}</div></section>
  <section class="panel-lite"><h3>Publish a district announcement</h3><form id="announcementForm"><label>Title<input name="title" required maxlength="180"></label><label>Message<textarea name="body" rows="3" required maxlength="4000"></textarea></label><label>Audience<select name="audience"><option value="all">All district members</option><option value="regional">Region members</option><option value="department">One church department</option></select></label><label>Region (for regional audience)<select name="region"><option value="">All regions</option>${regions.map(r=>`<option>${r}</option>`).join("")}</select></label><label>Department (for department audience)<select name="department"><option value="">Choose department</option>${departmentOptions()}</select></label><button class="btn btn-red">Publish announcement</button><p id="announcementMsg" class="message"></p></form></section>
  <section class="panel-lite"><h3>Publish training material</h3><form id="trainingForm"><label>Title<input name="title" required maxlength="180"></label><label>Category<input name="category" placeholder="Photography, video, graphics…" maxlength="80"></label><label>Description<textarea name="description" rows="3" maxlength="1500"></textarea></label><label>Resource link (optional)<input name="resource_url" type="url" placeholder="https://…"></label><button class="btn btn-red">Publish training resource</button><p id="trainingMsg" class="message"></p></form></section>`;
  host.querySelectorAll("[data-approve]").forEach(b=>b.onclick=()=>reviewApplication(b.dataset.approve,"approved"));
  host.querySelectorAll("[data-reject]").forEach(b=>b.onclick=()=>reviewApplication(b.dataset.reject,"rejected"));
  host.querySelectorAll("[data-card-email]").forEach(b=>b.onclick=()=>issueCard(b.dataset.cardEmail));
  $("#roleForm").onsubmit=saveRole;$("#unitForm").onsubmit=saveUnit;$("#departmentHeadForm").onsubmit=saveDepartmentAssignment;$("#announcementForm").onsubmit=publishAnnouncement;$("#trainingForm").onsubmit=publishTraining;
}
async function saveDepartmentAssignment(e){
  e.preventDefault();const v=Object.fromEntries(new FormData(e.target));
  const {error}=await db.from("profiles").update({department:v.department,is_department_head:v.is_department_head==="true"}).eq("id",v.user_id);
  setMessage("#departmentHeadMsg",error?error.message:"Department assignment saved.",!!error);if(!error)await loadAdminWorkspace();
}
async function reviewApplication(id,status){
  if(!confirm(`${status==="approved"?"Approve":"Reject"} this membership application?`))return;
  const {error}=await db.from("applications").update({status,reviewed_by:currentUser.id}).eq("id",id).eq("status","pending");
  if(error){alert("Could not update application: "+error.message);return}
  await loadAdminWorkspace();
}
async function issueCard(email){
  if(!confirm(`Issue a digital membership card for the approved applicant with ${email}? They must already have a member account.`))return;
  const {data,error}=await db.rpc("admin_issue_membership_card",{applicant_email:email});
  if(error){alert("Card was not issued: "+error.message);return}
  alert("Membership card issued: "+(data?.card_number||"complete"));
  await loadAdminWorkspace();
}
async function saveRole(e){
  e.preventDefault();const v=Object.fromEntries(new FormData(e.target));
  const scope={role:v.role,region_scope:v.region_scope||null,church_scope:v.church_scope.trim()||null,district_scope:v.district_scope.trim()||null};
  const {error}=await db.from("profiles").update(scope).eq("id",v.user_id);
  if(error){setMessage("#roleMsg",error.message,true);return}
  if(v.role==="executive"){
    const person=await db.from("profiles").select("full_name,email,church_name,region").eq("id",v.user_id).single();
    if(person.error){setMessage("#roleMsg","Role saved, but directory details could not be loaded: "+person.error.message,true);return}
    const {error:directoryError}=await db.from("executive_directory").upsert({user_id:v.user_id,display_name:person.data.full_name||person.data.email||"Executive",official_title:"District / Church Executive",church_name:scope.church_scope||person.data.church_name||"",region:scope.region_scope||person.data.region||""});
    if(directoryError){setMessage("#roleMsg","Role saved, but directory update failed: "+directoryError.message,true);return}
  }else{
    const {error:directoryError}=await db.from("executive_directory").delete().eq("user_id",v.user_id);
    if(directoryError){setMessage("#roleMsg","Role saved, but directory cleanup failed: "+directoryError.message,true);return}
  }
  setMessage("#roleMsg","Access assignment saved.",false);await loadAdminWorkspace();
}
async function saveUnit(e){
  e.preventDefault();const v=Object.fromEntries(new FormData(e.target));
  const {error}=await db.from("org_units").upsert({region:v.region,district:v.district.trim(),church_name:v.church_name.trim(),executive_user_id:v.executive_user_id||null},{onConflict:"region,district,church_name"});
  setMessage("#unitMsg",error?error.message:"Church / district record saved.",!!error);if(!error)await loadAdminWorkspace();
}
async function publishAnnouncement(e){
  e.preventDefault();const v=Object.fromEntries(new FormData(e.target));
  if(v.audience==="department"&&!v.department){setMessage("#announcementMsg","Choose a department.",true);return}
  const {error}=await db.from("announcements").insert({title:v.title.trim(),body:v.body.trim(),audience:v.audience,region:v.audience==="regional"?(v.region||null):null,department:v.audience==="department"?v.department:null,published:true,created_by:currentUser.id});
  setMessage("#announcementMsg",error?error.message:"Announcement published.",!!error);if(!error){e.target.reset();await loadAnnouncements(true)}
}
async function publishTraining(e){
  e.preventDefault();const v=Object.fromEntries(new FormData(e.target));
  const {error}=await db.from("training_resources").insert({title:v.title.trim(),description:v.description.trim(),category:v.category.trim()||"Training",resource_url:v.resource_url.trim()||null,published:true,created_by:currentUser.id});
  setMessage("#trainingMsg",error?error.message:"Training resource published.",!!error);if(!error){e.target.reset();await loadTraining(true)}
}
async function loadPublicContent(){
  if(!db){$("#publicTraining").innerHTML='<div class="empty-state">Connect Supabase to display published training materials.</div>';$("#publicAnnouncements").innerHTML='<div class="empty-state">Connect Supabase to display announcements.</div>';return}
  await Promise.all([loadTraining(false),loadAnnouncements(false)]);
}
if(db){
  loadPublicContent();
  db.auth.getSession().then(({data})=>{if(data.session)loadDashboard()});
}else{
  loadPublicContent();
  $("#applicationMessage").textContent="Portal preview mode: connect Supabase to enable applications, sign-in and member services.";
}
