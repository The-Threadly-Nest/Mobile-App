// Generate a reviewable patch for statically identifiable solid tomato buttons.
const fs=require('node:fs'),path=require('node:path'),ts=require('typescript');
const root=path.resolve(__dirname,'..');let patch='*** Begin Patch\n',count=0;
function visit(n,fn){fn(n);ts.forEachChild(n,c=>visit(c,fn));}
function walk(dir){for(const entry of fs.readdirSync(dir,{withFileTypes:true})){
 const file=path.join(dir,entry.name);if(entry.isDirectory()){walk(file);continue;}if(!file.endsWith('.tsx')||file.endsWith('Button.tsx'))continue;
 const original=fs.readFileSync(file,'utf8').replace(/\r\n/g,'\n'),source=ts.createSourceFile(file,original,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX),filled=new Set(),edits=new Map();
 visit(source,n=>{if(ts.isPropertyAssignment(n)&&ts.isObjectLiteralExpression(n.initializer)&&!/active|selected/i.test(n.name.getText(source))&&n.initializer.properties.some(p=>ts.isPropertyAssignment(p)&&p.name.getText(source)==='backgroundColor'&&/^(?:["']#f96951["']|TOMATO|colors.primary)$/i.test(p.initializer.getText(source))))filled.add(n.name.getText(source));});
 visit(source,n=>{if(!ts.isJsxElement(n)||!['Pressable','TouchableOpacity','TouchableHighlight'].includes(n.openingElement.tagName.getText(source)))return;
 const attrs=n.openingElement.attributes.properties;const style=attrs.find(a=>ts.isJsxAttribute(a)&&a.name.getText(source)==='style'),classes=attrs.find(a=>ts.isJsxAttribute(a)&&a.name.getText(source)==='className');
 let tomato=!!classes&&/bg-(?:tomato|\[#f96951\])/i.test(classes.getText(source));
 if(style)visit(style,c=>{if(ts.isPropertyAccessExpression(c)&&c.expression.getText(source)==='styles'&&filled.has(c.name.text))tomato=true;if(ts.isPropertyAssignment(c)&&c.name.getText(source)==='backgroundColor'&&/^(?:["']#f96951["']|TOMATO|colors.primary)$/i.test(c.initializer.getText(source)))tomato=true;});
 if(!tomato)return;
 visit(n,c=>{if(!ts.isJsxOpeningElement(c)&&!ts.isJsxSelfClosingElement(c))return;const tag=c.tagName.getText(source);if(tag!=='Text')return;
 const s=c.attributes.properties.find(a=>ts.isJsxAttribute(a)&&a.name.getText(source)==='style');
 if(s&&s.initializer&&ts.isJsxExpression(s.initializer)&&s.initializer.expression){const exp=s.initializer.expression;edits.set(s.getStart(source),{end:s.end,text:`style={[${exp.getText(source)}, { color: "#FFFFFF" }]}`});}
 else if(!s)edits.set(c.tagName.end,{end:c.tagName.end,text:' style={{ color: "#FFFFFF" }}'});
 });
 });
 if(!edits.size)continue;let updated=original;for(const [start,e]of[...edits].sort((a,b)=>b[0]-a[0]))updated=updated.slice(0,start)+e.text+updated.slice(e.end);
 const before=original.split('\n'),after=updated.split('\n');patch+='*** Update File: app-mobile/'+path.relative(root,file).replace(/\\/g,'/')+'\n';
 const changed=before.map((line,i)=>line!==after[i]?i:-1).filter(i=>i>=0);let groups=[];for(const i of changed){let last=groups.at(-1);if(last&&i-last.at(-1)<=5)last.push(i);else groups.push([i]);}
 for(const g of groups){patch+='@@\n';for(let i=Math.max(0,g[0]-2);i<=Math.min(before.length-1,g.at(-1)+2);i++)patch+=before[i]===after[i]?' '+before[i]+'\n':'-'+before[i]+'\n+'+after[i]+'\n';}count++;
 }}
walk(path.join(root,'app'));walk(path.join(root,'src/shared/components'));patch+='*** End Patch\n';
if(process.argv.includes('--summary'))console.log(count+' files');else process.stdout.write(patch);
