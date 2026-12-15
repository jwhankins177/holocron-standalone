/** Close only the filter popovers, not the surrounding Search & filters panel.
 * A checkbox inside the popover can be selected repeatedly. Pointer/focus
 * outside (including another picker), Escape and Done dismiss it.
 */
export function installFilterDismissal(doc:Document){
 const open=()=>Array.from(doc.querySelectorAll<HTMLDetailsElement>('.filter-panel .aspect-picker[open]'));
 const outside=(event:Event)=>{
  const target=event.target;
  if(!target)return;
  for(const picker of open())if(!picker.contains(target as Node))picker.open=false;
 };
 const escape=(event:KeyboardEvent)=>{
  if(event.key!=='Escape')return;
  const pickers=open();
  for(const picker of pickers){
   const restore=!!doc.activeElement&&picker.contains(doc.activeElement);
   picker.open=false;
   if(restore)picker.querySelector<HTMLElement>('summary')?.focus();
  }
 };
 // Capture phase works even when card buttons/modal handlers stop propagation.
 doc.addEventListener('pointerdown',outside,true);
 doc.addEventListener('click',outside,true);
 doc.addEventListener('focusin',outside,true);
 doc.addEventListener('keydown',escape,true);
 return ()=>{
  doc.removeEventListener('pointerdown',outside,true);
  doc.removeEventListener('click',outside,true);
  doc.removeEventListener('focusin',outside,true);
  doc.removeEventListener('keydown',escape,true);
 };
}
