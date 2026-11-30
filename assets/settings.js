(()=>{'use strict';
const CONFIG={API_URL:'https://plugingate-api.byronvareladiaz.workers.dev',SIGN_IN_URL:'/signin/',DASHBOARD_URL:'/repo/'};
const $=id=>document.getElementById(id),clerk=()=>window.Clerk,user=()=>clerk()?.user,identity=()=>user()?.id;
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const icons={profile:'<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',organizations:'<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M9 7h1m4 0h1M9 11h1m4 0h1M9 15h1m4 0h1M10 21v-3h4v3"/>',security:'<path d="m12 2 9 4v6c0 6-9 10-9 10S3 18 3 12V6z"/><path d="m8 12 3 3 5-6"/>',emails:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',sessions:'<rect x="3" y="3" width="18" height="13" rx="2"/><path d="M8 21h8M12 16v5"/>',repositories:'<rect x="4" y="3" width="16" height="17" rx="2"/><path d="M4 16h16M8 20v2M9 7h6"/>',appearance:'<circle cx="12" cy="12" r="9"/><path d="M12 3v18"/>',account:'<circle cx="12" cy="12" r="3"/><path d="M12 2v4m0 12v4M2 12h4m12 0h4M5 5l3 3m8 8 3 3M5 19l3-3m8-8 3-3"/>'};
const icon=k=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[k]||icons.security}</svg>`;
const groups=[['Personal settings',[['profile','Public profile'],['account','Account'],['appearance','Appearance']]],['Access and security',[['organizations','Organizations'],['verification','Verification'],['security','Password and authentication'],['sessions','Sessions'],['emails','Emails']]],['Development',[['repositories','Repositories'],['licenses','Licenses']]]];
let modal,section,epoch=0,openedUser=null,listener=false;
const content=()=>$('pg-content');
const title=(t,d)=>`<h2>${esc(t)}</h2><p class="pg-description">${esc(d)}</p><hr class="pg-rule">`;
const button=(id,t,secondary=false)=>`<button type="button" id="${id}" class="pg-button${secondary?' secondary':''}">${esc(t)}</button>`;
const field=(name,label,opts='')=>`<div class="pg-field"><label for="pg-${name}">${esc(label)}</label><input id="pg-${name}" name="${name}" ${opts}></div>`;
const status=s=>({unverified:'Unverified',pending_verification:'Pending verification',pending_review:'Pending Initial Review',ready_for_documents:'Ready for Documents',documents_submitted:'Documents Submitted',under_verification:'Under Verification',additional_documents_required:'Additional Documents Required',verified:'Verified Organization',suspended:'Suspended',rejected:'Rejected'}[s]||'Unknown');
function bind(id,fn){$(id)?.addEventListener('click',fn)}
function message(el,text,error=false){if(el){el.textContent=text;el.classList.toggle('pg-error',error)}}
function validView(n,id){return modal?.open&&epoch===n&&identity()===id&&openedUser===id}
async function api(path,method='GET',body){const session=clerk()?.session,id=identity();if(!session||!id)throw Error('Please sign in again.');const token=await session.getToken();if(!token||identity()!==id||clerk()?.session?.id!==session.id)throw Error('Account changed. Please reopen settings.');const res=await fetch(CONFIG.API_URL+path,{method,headers:{Authorization:`Bearer ${token}`,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),credentials:'omit',cache:'no-store'});const data=await res.json().catch(()=>({}));if(!res.ok)throw Error(data.error||'Organization service unavailable.');if(identity()!==id)throw Error('Account changed.');return data}
function close(){if(modal?.open)modal.close()}
function clerkProfile(){close();clerk().openUserProfile()}
function theme(){let t='light';try{t=localStorage.getItem('pg-settings-theme')||'light'}catch{}return t}
function applyTheme(){const t=theme();modal.dataset.dark=String(t==='dark'||(t==='system'&&matchMedia('(prefers-color-scheme: dark)').matches))}
function build(){if(modal)return;modal=document.createElement('dialog');modal.className='pg-settings';modal.setAttribute('aria-labelledby','pg-title');modal.innerHTML=`<div class="pg-shell"><div class="pg-header"><span id="pg-title">Account Settings</span><button class="pg-close" type="button" aria-label="Close settings">×</button></div><div class="pg-body"><aside class="pg-sidebar"><div class="pg-summary"><img id="pg-avatar" alt=""><div><strong id="pg-name"></strong><br><small id="pg-email"></small></div></div>${groups.map(([g,items])=>`<div class="pg-group">${g}</div>${items.map(([k,t])=>`<button type="button" class="pg-nav" data-section="${k}">${icon(k)}${t}</button>`).join('')}`).join('')}</aside><section id="pg-content" class="pg-content"></section></div></div>`;document.body.append(modal);modal.querySelector('.pg-close').onclick=close;modal.addEventListener('click',e=>{if(e.target===modal)close()});modal.addEventListener('close',()=>{epoch++;openedUser=null;content().replaceChildren()});modal.querySelectorAll('[data-section]').forEach(b=>b.onclick=()=>show(b.dataset.section));}
function summary(){const u=user();$('pg-name').textContent=u.fullName||u.username||'IronGate Account';$('pg-email').textContent=u.primaryEmailAddress?.emailAddress||'';const a=$('pg-avatar');if(u.imageUrl)a.src=u.imageUrl;else a.removeAttribute('src')}
function open(k='profile'){if(!clerk()?.loaded){alert('IronGate Accounts is still loading. Please try again.');return}if(!user()||!clerk().session){location.assign(CONFIG.SIGN_IN_URL);return}build();openedUser=identity();if(!listener){listener=true;clerk().addListener(()=>{if(modal?.open&&(openedUser!==identity()||!clerk().session))close()})}summary();applyTheme();if(!modal.open)modal.showModal();show(k)}
function show(k){epoch++;section=k;modal.querySelectorAll('[data-section]').forEach(b=>{b.classList.toggle('active',b.dataset.section===k);if(b.dataset.section===k)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current')});content().scrollTop=0;switch(k){case 'organizations':return organizations();case 'profile':return profile();case 'appearance':return appearance();case 'account':return account();case 'verification':content().innerHTML=title('Verification','Individual and corporate verification')+'<div class="pg-panel">Identity verification is not yet available. Corporate verification status is shown in Organizations.</div>'+button('pg-orgs','View Organizations');bind('pg-orgs',()=>show('organizations'));break;case 'repositories':content().innerHTML=title('Repositories','Manage your PlugGate projects.')+`<a class="pg-button" href="${CONFIG.DASHBOARD_URL}">Open Repository Dashboard</a>`;break;case 'licenses':content().innerHTML=title('Licenses','IronC license management is not yet connected.');break;case 'emails':content().innerHTML=title('Emails','Email addresses associated with your account.')+(user().emailAddresses||[]).map(e=>`<div class="pg-panel">${esc(e.emailAddress)}<br><span class="pg-status">${e.verification?.status==='verified'?'Verified':'Not verified'}</span></div>`).join('')+button('pg-clerk','Manage email addresses');bind('pg-clerk',clerkProfile);break;case 'security':case 'sessions':content().innerHTML=title(k==='security'?'Password and authentication':'Sessions','Manage these settings through your IronGate account.')+button('pg-clerk','Open account management');bind('pg-clerk',clerkProfile);break;default:profile()}}
async function verificationNotice(){const n=epoch,id=identity();try{const data=await api('/v1/organizations');if(!validView(n,id))return;for(const o of data.organizations||[]){if(!['ready_for_documents','additional_documents_required'].includes(o.review_stage))continue;const div=document.createElement('div');div.className='pg-notice';const link=document.createElement('a');link.href='/verification/?org='+encodeURIComponent(o.id);link.textContent=o.display_name+' — '+status(o.review_stage)+' · Submit Documents';div.append(link);content().prepend(div);}}catch{}}
function profile(){const u=user();content().innerHTML=title('Public profile','Manage your IronGate account profile.')+`<form id="pg-profile"><div class="pg-grid">${field('firstName','First name',`maxlength="100" value="${esc(u.firstName)}"`)}${field('lastName','Last name',`maxlength="100" value="${esc(u.lastName)}"`)}</div>${field('username','Username',`readonly value="${esc(u.username||'Not configured')}"`)}${field('avatar','Profile picture','type="file" accept="image/png,image/jpeg,image/webp"')}<button class="pg-button" type="submit">Save changes</button><p id="pg-profile-status" role="status"></p></form>`;$('pg-profile').onsubmit=async e=>{e.preventDefault();const f=e.currentTarget,b=f.querySelector('button'),m=$('pg-profile-status'),n=epoch,id=identity();b.disabled=true;try{const file=$('pg-avatar')&&f.elements.avatar.files[0];if(file&&(file.size>5*1024*1024||!['image/png','image/jpeg','image/webp'].includes(file.type)))throw Error('Choose a PNG, JPEG or WebP under 5 MB.');await u.update({firstName:f.elements.firstName.value.trim(),lastName:f.elements.lastName.value.trim()});if(file&&identity()===id)await u.setProfileImage({file});if(validView(n,id)){summary();message(m,'Profile saved.')}}catch(err){message(m,err.errors?.[0]?.message||err.message,true)}finally{b.disabled=false}};publicDirectorySettings();verificationNotice()}
async function publicDirectorySettings() {
  const n = epoch;
  const id = identity();
  const panel = document.createElement('section');
  panel.className = 'pg-panel';
  panel.innerHTML = `<h3>PlugGate directory</h3>
    <p>Publish a searchable profile under your PlugGate username. Leave public email blank to keep it off your profile.</p>
    <p id="pg-directory-status" role="status">Loading profile settings…</p>
    <form id="pg-directory-form" hidden>
      ${field('directoryName', 'PlugGate username', 'required minlength="3" maxlength="32" autocomplete="off"')}
      ${field('publicEmail', 'Public email (optional)', 'type="email" maxlength="254" autocomplete="off"')}
      <div class="pg-actions">
        <button class="pg-button" type="submit">Publish profile</button>
        <button class="pg-button secondary" type="button" id="pg-directory-remove" hidden>Unpublish profile</button>
        <a id="pg-directory-link" hidden>View profile</a>
      </div>
    </form>`;
  content().append(panel);
  const status = $('pg-directory-status');
  const form = $('pg-directory-form');
  const link = $('pg-directory-link');
  const remove = $('pg-directory-remove');
  const publish = form.querySelector('[type="submit"]');

  function renderDirectory(profile) {
    form.elements.directoryName.value = profile?.username ?? user()?.username ?? '';
    form.elements.publicEmail.value = profile?.publicEmail ?? '';
    publish.textContent = profile ? 'Save public profile' : 'Publish profile';
    link.hidden = remove.hidden = !profile;
    if (profile) link.href = profile.accountNumber
          ? '/people/' + encodeURIComponent(profile.accountNumber)
          : '/people/?username=' + encodeURIComponent(profile.username);
  }

  try {
    const { profile } = await api('/v1/profile-settings');
    if (!validView(n, id)) return;
    renderDirectory(profile);
    form.hidden = false;
    message(status, profile ? 'Your profile is public.' : 'Your profile is unpublished.');
  } catch (error) {
    if (validView(n, id)) message(status, error.message, true);
    return;
  }

  async function update(method, payload) {
    publish.disabled = remove.disabled = true;
    try {
      const { profile } = await api('/v1/profile-settings', method, payload);
      if (!validView(n, id)) return;
      renderDirectory(profile);
      message(status, profile ? 'Public profile saved.' : 'Profile unpublished.');
    } catch (error) {
      if (validView(n, id)) message(status, error.message, true);
    } finally {
      publish.disabled = remove.disabled = false;
    }
  }

  form.onsubmit = event => {
    event.preventDefault();
    update('PUT', {
      username: form.elements.directoryName.value,
      publicEmail: form.elements.publicEmail.value
    });
  };
  remove.onclick = () => update('DELETE');
}

function account(){content().innerHTML=title('Account','Manage your IronGate account.')+`<div class="pg-panel">Account ID: ${esc(identity())}</div>`+button('pg-clerk','Manage IronGate Account',true)+' '+button('pg-signout','Sign Out')+'<p id="pg-account-status" role="status"></p>';bind('pg-clerk',clerkProfile);bind('pg-signout',async()=>{try{await clerk().signOut({redirectUrl:'/'});location.replace('/')}catch{message($('pg-account-status'),'Unable to sign out.',true)}})}
function appearance(){content().innerHTML=title('Appearance','Theme applies to this popup on this device.')+'<div class="pg-field"><label for="pg-theme">Color theme</label><select id="pg-theme"><option value="light">Light</option><option value="dark">Dark</option><option value="system">System</option></select></div>';$('pg-theme').value=theme();$('pg-theme').onchange=e=>{try{localStorage.setItem('pg-settings-theme',e.target.value)}catch{}applyTheme()}}
async function organizations(){const n=++epoch,id=identity();content().innerHTML=title('Organizations','Create and manage organizations associated with your account.')+'<p role="status">Loading organizations…</p>';try{const data=await api('/v1/organizations');if(!validView(n,id))return;const list=data.organizations;if(!Array.isArray(list))throw Error('Invalid organization response.');content().innerHTML=title('Organizations','Create and manage organizations associated with your account.')+(list.length?'<div id="pg-list"></div>':`<div class="pg-empty">${icon('organizations')}<h3>No organizations yet</h3><p class="pg-help">Create an organization to manage your business and plugins.</p></div>`)+`<div class="pg-actions">${button('pg-create','+ Create an Organization')}</div>`;if(list.length)list.forEach(o=>{const card=document.createElement('div');card.className='pg-org';card.innerHTML=`<div class="pg-org-icon">${esc(o.display_name?.[0]?.toUpperCase()||'O')}</div><div class="pg-org-info"><strong>${esc(o.display_name)}</strong><br><small class="pg-help">${esc(o.team_size)} personnel declared</small><br><span class="pg-status">${esc(status(o.review_stage||o.status))}</span></div><button class="pg-button secondary" type="button">Manage</button>`;card.querySelector('button').onclick=()=>details(o);$('pg-list').append(card)});bind('pg-create',createForm)}catch(e){if(!validView(n,id))return;content().innerHTML=title('Organizations','Manage your PlugGate organizations.')+`<p class="pg-error" role="status">${esc(e.message)}</p>`+button('pg-retry','Retry',true);bind('pg-retry',organizations)}}
function details(o){epoch++;content().innerHTML=button('pg-back','← Back to organizations',true)+title(o.display_name,'Organization details and verification.')+`<div class="pg-panel"><strong>${esc(status(o.review_stage||o.status))}</strong><p>Verification is reviewed separately by IronGate Industries.</p></div>`+Object.entries({'Registrant':o.registrant_name,'Declared size':o.team_size,'Registration declared':o.registered?'Yes':'No',...(o.registered?{'Legal name':o.legal_name,'Country':o.country,'Jurisdiction':o.jurisdiction,'Registration number':o.registration_number,'Website':o.website,'Corporate position':o.representative_title,'Corporate email':o.corporate_email}:{})}).map(([k,v])=>`<div class="pg-panel"><strong>${esc(k)}</strong><br>${esc(v||'—')}</div>`).join('')+'<div class="pg-notice">Employee management, identity verification and agreement signing are not yet available.</div>';if(['ready_for_documents','additional_documents_required','documents_submitted','under_verification'].includes(o.review_stage)){const a=document.createElement('a');a.className='pg-button';a.href='/verification/?org='+encodeURIComponent(o.id);a.textContent=['ready_for_documents','additional_documents_required'].includes(o.review_stage)?'Submit Documents':'View Verification';content().prepend(a);}bind('pg-back',organizations)}
function createForm(){const n=++epoch,id=identity();content().innerHTML=button('pg-back','← Back to organizations',true)+title('Create an Organization','Register a business or independent publishing identity.')+`<form id="pg-org-form">${field('displayName','Organization display name','maxlength="100" required')}${field('registrantName',"Registrant’s full legal name",`maxlength="150" required value="${esc(user().fullName)}"`)}${field('teamSize','Organization size (including yourself)','type="number" min="1" max="1000000" step="1" value="1" required')}<div class="pg-field"><label for="pg-registered">Is the organization legally registered?</label><select name="registered" id="pg-registered"><option value="no">No</option><option value="yes">Yes</option></select></div><p id="pg-warning" class="pg-error" hidden>Multi-person corporate organizations must be legally registered. Independent developers may collaborate through shared repositories.</p><div id="pg-legal" hidden><h3>Legal organization information</h3>${field('legalName','Registered legal name','maxlength="200" data-required')}${field('country','Country of registration','maxlength="100" data-required')}${field('jurisdiction','Registration jurisdiction','maxlength="100" data-required')}${field('registrationNumber','Business registration number','maxlength="100" data-required')}${field('website','Corporate website (optional)','type="url" maxlength="300"')}${field('representativeTitle','Corporate position','maxlength="100" data-required')}${field('corporateEmail','Corporate email address','type="email" maxlength="254" data-required')}<div class="pg-notice">Business registration documents, representative identity and signing authority, and signed personnel agreements will be required during verification. This form does not grant verified status.</div></div><label class="pg-check"><input type="checkbox" name="attested" required><span>I confirm that the information is accurate and I am authorized to request creation of this organization.</span></label><div class="pg-actions"><button class="pg-button" type="submit">Create Organization</button>${button('pg-cancel','Cancel',true)}</div><p id="pg-org-status" role="status"></p></form>`;const f=$('pg-org-form'),b=f.querySelector('[type=submit]'),m=$('pg-org-status');let busy=false;function refresh(){const reg=f.elements.registered.value==='yes',blocked=Number(f.elements.teamSize.value)>1&&!reg;$('pg-legal').hidden=!reg;$('pg-legal').querySelectorAll('input').forEach(i=>{i.disabled=!reg;i.required=reg&&i.hasAttribute('data-required')});$('pg-warning').hidden=!blocked;b.disabled=busy||blocked||!f.elements.attested.checked}f.oninput=refresh;f.onchange=refresh;bind('pg-back',organizations);bind('pg-cancel',organizations);f.onsubmit=async e=>{e.preventDefault();if(busy||!f.reportValidity()||b.disabled)return;const data=Object.fromEntries(new FormData(f));data.teamSize=Number(data.teamSize);data.registered=data.registered==='yes';data.attested=f.elements.attested.checked;busy=true;refresh();message(m,'Creating organization…');try{await api('/v1/organizations','POST',data);if(validView(n,id))await organizations()}catch(err){if(validView(n,id))message(m,err.message,true)}finally{busy=false;if(f.isConnected)refresh()}};refresh()}
window.PlugGateSettings={open,close};document.addEventListener('click',e=>{const t=e.target.closest?.('[data-pg-settings]');if(t){e.preventDefault();open(t.dataset.pgSettings||'profile')}});
})();