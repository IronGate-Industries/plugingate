(() => {
  'use strict';
  const $=id=>document.getElementById(id);
  const repoId=new URL(location.href).searchParams.get('id');
  const endpoint='https://plugingate-api.byronvareladiaz.workers.dev/v1/repository-collaboration';
  const workspace=$('workspace'), detail=$('detail-content'), dialog=$('details');
  let model, branch='main', selectedReview=null;
  const el=(tag,text='',className='')=>{
    const node=document.createElement(tag);
    node.textContent=text;
    if(className) node.className=className;
    return node;
  };
  const button=(label,action,style='')=>{
    const node=el('button',label,style);
    node.type='button';
    node.addEventListener('click',()=>run(action,node));
    return node;
  };
  const input=(caption,type='text')=>{
    const field=el('input');field.type=type;
    const label=el('label',caption);label.append(' ',field);
    return {field,label};
  };
  const dropdown=(values,selected)=>{
    const box=el('select');
    for(const [value,label] of values) box.add(new Option(label,value));
    if(selected!=null) box.value=selected;
    return box;
  };
  const panel=title=>{
    const card=el('section','','card');
    card.append(el('h2',title));
    return card;
  };
  function show(node){
    detail.replaceChildren(node);
    if(!dialog.open)dialog.showModal();
  }
  function close(){dialog.close();selectedReview=null;}
  $('close').addEventListener('click',close);
  dialog.addEventListener('close',()=>{selectedReview=null;detail.replaceChildren();});
  async function run(action,control){
    if(control?.disabled)return;
    if(control)control.disabled=true;
    $('status').textContent='';
    try{await action();}
    catch(error){$('status').textContent=error.message;
      if(dialog.open){
        let note=detail.querySelector('[data-error]');
        if(!note){note=el('p');note.dataset.error='true';note.setAttribute('role','alert');detail.prepend(note);}
        note.textContent=error.message;
      }}
    finally{if(control?.isConnected)control.disabled=false;}
  }
  async function request(query={}, data=null, repository=repoId){
    const session=window.Clerk.session;
    const token=await session?.getToken();
    if(!token||window.Clerk.session?.id!==session?.id)throw Error('Sign in again to continue.');
    const url=new URL(endpoint);
    if(repository)url.searchParams.set('repositoryId',repository);
    Object.entries(query).forEach(([key,value])=>url.searchParams.set(key,value));
    const response=await fetch(url,{
      method:data?'POST':'GET',
      headers:{Authorization:'Bearer '+token,...(data?{'Content-Type':'application/json'}:{})},
      body:data?JSON.stringify(data):undefined,redirect:'error',cache:'no-store'
    });
    if(window.Clerk.session?.id!==session.id)throw Error('Your account changed. Reload this page.');
    const result=await response.json();
    if(!response.ok)throw Error(result.error||'Repository request failed.');
    return result;
  }
  const change=data=>request({},data);
  function textView(title,content){
    const box=el('div');box.append(el('h3',title),el('pre',content===null?'File absent':content));return box;
  }
  function changed(a,b){
    const map=files=>new Map(files.map(file=>[file.path,file.content]));
    const base=map(a), target=map(b);
    return [...new Set([...base.keys(),...target.keys()])].sort()
       .filter(path=>base.get(path)!==target.get(path))
       .map(path=>({path,a:base.get(path)??null,b:target.get(path)??null}));
  }
  function compareView(a,b,titleA,titleB){
    const content=el('section');
    const files=changed(a,b);
    if(!files.length){content.append(el('p','No file differences.'));return content;}
    const list=el('ul');
    const comparison=el('div','','grid');
    for(const file of files){
      const item=el('li');
      item.append(button((file.a===null?'Added · ':file.b===null?'Removed · ':'Changed · ')+file.path,()=>{
        comparison.replaceChildren(textView(titleA,file.a),textView(titleB,file.b));
      }));
      list.append(item);
    }
    comparison.replaceChildren(textView(titleA,files[0].a),textView(titleB,files[0].b));
    content.append(list,comparison);
    return content;
  }
  function canWrite(){return ['owner','write'].includes(model.repository.role)&&model.repository.status==='active';}
  function isOwner(){return model.repository.role==='owner';}

  async function directory(){
    const result=await request({},null,null);
    const card=panel('Shared with you');
    card.append(el('p','Your IronGate account ID is '+result.user_id,'muted'));
    if(!result.shared.length)card.append(el('p','No shared repositories or invitations.'));
    for(const item of result.shared){
      const line=el('p');const link=el('a',item.name);
      link.href='?id='+encodeURIComponent(item.id);
      line.append(link,' · '+item.role+(item.accepted?'':' · Invitation'));
      card.append(line);
    }
    workspace.replaceChildren(card);
  }
  async function refresh(){
    model=await request();
    $('title').textContent=model.repository.name;
    if(model.invitation){
      const card=panel('Repository invitation');
      card.append(el('p','You were invited with '+model.invitation+' access.'),
        button('Accept invitation',async()=>{await change({action:'accept'});await refresh();},'blue'));
      workspace.replaceChildren(card);
      return;
    }
    if(!model.branches.includes(branch))branch='main';
    const shell=el('div');
    shell.append(el('p','Access: '+model.repository.role+' · Account ID: '+model.user_id,'muted'));
    if(model.repository.status!=='active')shell.append(el('p','This repository is under review. Writes are disabled.'));
    const branches=panel('Branches');
    const controls=el('div','','row');
    const names=model.branches.map(name=>[name,name]);
    const selector=dropdown(names,branch);selector.setAttribute('aria-label','Current branch');
    const against=dropdown(names,'main');against.setAttribute('aria-label','Comparison branch');
    const list=el('div');
    controls.append(selector,against,button('Compare branches',async()=>{
      const a=against.value,b=selector.value;
      const [base,target]=await Promise.all([request({branch:a}),request({branch:b})]);
      show(compareView(base.files,target.files,a,b));
    }));
    if(canWrite()){
      const create=input('New branch from main');
      controls.append(create.label,button('Create branch',async()=>{
        const name=create.field.value.trim();
        await change({action:'branch',branch:name});branch=name;await refresh();
      }));
    }
    selector.addEventListener('change',()=>run(async()=>{branch=selector.value;await showBranch(list,branch);}));
    branches.append(controls,list);shell.append(branches);
    const prs=panel('Pull requests');
    for(const pr of model.pull_requests){
      const row=el('p');
      row.append(button(pr.title,()=>openReview(pr.id)),' · '+pr.branch+' → main · '+pr.state);
      prs.append(row);
    }
    if(!model.pull_requests.length)prs.append(el('p','No pull requests.'));
    if(isOwner()&&model.repository.status==='active')shell.append(ownerSettings());
    shell.append(prs);workspace.replaceChildren(shell);
    await showBranch(list,branch);
  }

  async function showBranch(parent,name){
    const snapshot=await request({branch:name});
    if(name!==branch||!parent.isConnected)return;
    const list=el('ul');
    for(const file of snapshot.files){
      const li=el('li');li.append(button(file.path,()=>openBranchFile(snapshot,file)));list.append(li);
    }
    const commands=el('div','','row');
    if(name==='main')commands.append(el('p',model.required_approvals
      ?'Main is protected and changes require a reviewed pull request.'
      :'Use the repository workspace to commit directly to main.','muted'));
    if(name!=='main'&&canWrite()){
      commands.append(button('Add file',()=>openBranchFile(snapshot,null)));
      const title=input('Pull request title');
      commands.append(title.label,button('Open pull request',async()=>{
        await change({action:'open_pr',branch:name,title:title.field.value.trim()});
        await refresh();
      },'blue'));
    }
    parent.replaceChildren(commands,list);
  }

  function openBranchFile(snapshot,file){
    if(snapshot.name==='main'||!canWrite()){show(textView(file.path,file.content));return;}
    const form=el('section');
    const path=input('Path');
    path.field.value=file?.path??'';path.field.readOnly=Boolean(file);
    const editor=el('textarea');editor.value=file?.content??'';editor.maxLength=12000;editor.setAttribute('aria-label','File contents');
    const actions=el('div','','row');
    const persist=async content=>{
      await change({action:'edit',branch:snapshot.name,head:snapshot.head,path:path.field.value,content});
      close();await refresh();
    };
    actions.append(button('Save branch file',()=>persist(editor.value),'blue'));
    if(file)actions.append(button('Remove file',async()=>{if(confirm('Remove this file from the feature branch?'))await persist(null);}));
    form.append(el('h2',snapshot.name),path.label,editor,actions);show(form);
  }

  function ownerSettings(){
    const settings=panel('Protection and collaborators');
    const approval=input('Required approvals on main','number');
    approval.field.min=0;approval.field.max=3;approval.field.value=model.required_approvals;
    settings.append(el('p','0 allows direct commits. 1–3 require that many independent approvals before a pull request can merge.','muted'),
      approval.label,button('Save protection',async()=>{await change({action:'protect',approvals:approval.field.valueAsNumber});await refresh();}));
    const account=input('IronGate account ID');
    const role=dropdown([['read','Read files'],['write','Edit branches and comment'],['review','Comment and approve']]);
    role.setAttribute('aria-label','Collaborator role');
    const controls=el('div','','row');
    controls.append(account.label,role,button('Invite collaborator',async()=>{
      await change({action:'invite',user_id:account.field.value.trim(),role:role.value});await refresh();
    },'blue'));
    settings.append(controls);
    for(const member of model.members){
      const row=el('div','','row');
      row.append(el('span',member.user_id+' · '+member.role+' · '+(member.accepted?'Accepted':'Invited')),
        button('Remove access',async()=>{
          if(confirm('Remove this collaborator’s access?')){
            await change({action:'remove',user_id:member.user_id});await refresh();
          }
        }));
      settings.append(row);
    }
    return settings;
  }

  async function openReview(id){
    const data=await request({pr:id});
    selectedReview=id;
    const pr=data.pr;
    const active=model.repository.status==='active'&&pr.state==='open';
    const action=(name,extra={})=>change({action:name,pr_id:id,head:pr.branch_head,epoch:pr.main_epoch,...extra});
    const section=el('section');
    section.append(el('h2',pr.title),el('p',pr.branch+' → main · '+pr.state+' · '+data.approvals+' / '+pr.required+' approvals'));
    section.append(compareView(data.main,data.branch,'Main',pr.branch));
    const comments=panel('Inline review');
    for(const note of data.comments){
      comments.append(el('p',note.path+':'+note.line+' · '+note.author+(note.branch_head!==pr.branch_head?' · Earlier branch revision':'')),
        el('pre',note.message));
    }
    if(active&&model.repository.role!=='read'&&data.branch.length){
      const file=dropdown(data.branch.map(f=>[f.path,f.path]));file.setAttribute('aria-label','Review file');
      const line=input('Line','number');line.field.min=1;line.field.value=1;
      const anchor=el('pre');
      const preview=()=>{
        const selected=data.branch.find(item=>item.path===file.value);
        const lines=selected.content.split('\n');
        line.field.max=lines.length;
        anchor.textContent=lines[line.field.valueAsNumber-1]??'Choose a valid line.';
      };
      file.addEventListener('change',()=>{line.field.value=1;preview();});
      line.field.addEventListener('input',preview);preview();
      const comment=el('textarea');comment.maxLength=1000;comment.setAttribute('aria-label','Review comment');
      comments.append(file,line.label,anchor,comment,button('Add inline comment',async()=>{
        await action('comment',{path:file.value,line:line.field.valueAsNumber,message:comment.value});
        await openReview(id);
      },'blue'));
    }
    section.append(comments);
    if(data.conflicts.length){
      const merge=panel('Resolve conflicts');
      const result=[];
      for(const conflict of data.conflicts){
        const columns=el('div','','grid three');
        columns.append(textView('Common base',conflict.base),textView('Main',conflict.main),textView(pr.branch,conflict.branch));
        merge.append(el('h3',conflict.path),columns);
        if(active&&canWrite()){
          const mode=dropdown([['','Choose a resolution'],['main','Keep main'],['branch','Keep branch'],['custom','Edit result'],['remove','Remove file']]);
          mode.setAttribute('aria-label','Resolution for '+conflict.path);
          const edit=el('textarea');edit.maxLength=12000;edit.value=conflict.branch??'';edit.hidden=true;
          mode.addEventListener('change',()=>{edit.hidden=mode.value!=='custom';});
          merge.append(mode,edit);result.push({conflict,mode,edit});
        }
      }
      if(result.length)merge.append(button('Save resolutions to branch',async()=>{
        const resolutions=result.map(({conflict,mode,edit})=>{
          if(!mode.value)throw Error('Choose a resolution for each conflict.');
          return {path:conflict.path,content:mode.value==='custom'?edit.value:mode.value==='remove'?null:conflict[mode.value]};
        });
        await action('resolve',{resolutions});await refresh();await openReview(id);
      },'blue'));
      section.append(merge);
    }
    const tools=el('div','','row');
    if(active&&['owner','review'].includes(model.repository.role)&&pr.author!==model.user_id&&!data.conflicts.length)
      tools.append(button('Approve current revision',async()=>{await action('approve');await openReview(id);}));
    if(active&&isOwner()&&!data.conflicts.length)
      tools.append(button('Merge into main',async()=>{
        if(!confirm('Merge this pull request into main?'))return;
        await action('merge',{resolutions:[]});close();await refresh();
      },'blue'));
    if(active&&(isOwner()||pr.author===model.user_id))
      tools.append(button('Close pull request',async()=>{
        if(!confirm('Close this pull request?'))return;
        await action('close_pr');close();await refresh();
      }));
    section.append(tools);show(section);
  }

  window.addEventListener('load',()=>run(async()=>{
    if(!window.Clerk)throw Error('Authentication service unavailable.');
    await window.Clerk.load({ui:{ClerkUI:window.__internal_ClerkUICtor}});
    if(!window.Clerk.session){location.replace('/signin/');return;}
    if(repoId)await refresh();else await directory();
  }));
})();
