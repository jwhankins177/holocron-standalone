export type OptionSection='root'|'page'|'workspace'|'display'|'tools';
export const optionSections:readonly {id:Exclude<OptionSection,'root'>;title:string;description:string}[]=[
 {id:'page',title:'This page',description:'Import, export and page actions'},
 {id:'workspace',title:'Workspace',description:'Backups, sync settings and updates'},
 {id:'display',title:'Display & cards',description:'Appearance, scores, prices and home page'},
 {id:'tools',title:'Tools & labs',description:'Strategy, deckbuilding, market and beta'}
];
export function optionSectionTitle(section:OptionSection){return optionSections.find(s=>s.id===section)?.title??'Options'}
