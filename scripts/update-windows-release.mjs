// Stage the tested public installer, the legacy redirect and the update
// notification together. The release tag must already be public.
import {execFileSync} from 'node:child_process';
import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {strict as assert} from 'node:assert';
const tag=process.argv[2];
assert.match(tag??'',/^native-test-\d{8}-r\d+$/);
const repo='bondyfan/AmongTheCity';
const gh=(...args)=>execFileSync('gh',[...args,'--repo',repo],{encoding:'utf8'});
const release=JSON.parse(gh('release','view',tag,'--json','isDraft,assets,tagName'));
assert(!release.isDraft&&release.tagName===tag);
const receipt=JSON.parse(gh('release','download',tag,'-p','windows-release.json','-O','-'));
assert(receipt.tag===tag&&Number.isSafeInteger(receipt.build)&&receipt.build>0);
for(const [name,bytes,sha] of [['AmongTheCity-Native.exe',receipt.bytes,receipt.sha256],
    ['City.zip',receipt.dataBytes,receipt.dataSha256]]){
  const asset=release.assets.find(a=>a.name===name);
  assert.match(sha,/^[a-f0-9]{64}$/);
  assert(asset&&asset.size===bytes&&asset.digest==='sha256:'+sha,name+' must match the verified release');
}
const file=path=>new URL('../'+path,import.meta.url);
const target=file('public/windows-release.json');
const read=path=>readFileSync(path,'utf8');
if(existsSync(target)){
  const current=JSON.parse(read(target));
  assert(receipt.build>current.build||current.tag===tag&&current.sha256===receipt.sha256,'Refusing a rollback');
}
const label='https://github.com/'+repo+'/releases/download/'+tag+'/AmongTheCity-Native.exe';
const paths=['js/windows-desktop.js','public/_redirects'].map(file);
const changes=paths.map(path=>{
  const before=read(path);
  const updated=before.replace(/native-test-\d{8}-r\d+\/AmongTheCity-Native.exe/,tag+'/AmongTheCity-Native.exe');
  assert(updated.includes(label));
  return updated;
});
paths.forEach((path,i)=>writeFileSync(path,changes[i]));
writeFileSync(target,JSON.stringify(receipt,null,2)+'\n');
console.log(label,receipt);
