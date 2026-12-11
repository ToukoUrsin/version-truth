import { call } from '../lib/meko.mjs';
const OLD='5cc94443-ecfc-46fb-b2af-877299dac617', NEW='db0206e2-2e7c-47b2-a580-3d0e367c10c6';
const step=process.argv[2];
const c = await call('conversation_create',{datapack_id:NEW, title:'amp setup', agent_id:'setup'});
const show=(t,r)=>console.log(t, JSON.stringify(r).replace(/"cloud_admin_password":"[^"]*"/,'"cloud_admin_password":"<hidden>"').slice(0,1500));
if (step==='budget') show('budget', await call('amp_core_budget',{datapack_id:NEW, conversation_id:c.id}));
if (step==='resize') show('resize', await call('amp_compute_resize',{cluster_id:'13f7bc1b-bf5d-45de-9e1e-7c6f4cb14bd2',branch_id:'20417844-a70a-40aa-a6d2-e2051ab248de',compute_id:'ba4111d5-ee0e-4c7c-8deb-7c9d4e44c475',cpu:'250m',memory:'2Gi',datapack_id:OLD,conversation_id:c.id}));
if (step==='create') show('create', await call('amp_cluster_create',{name:'version-truth',datapack_id:NEW,with_writer:true,cpu:'250m',memory:'2Gi',password:process.env.VT_PG_PASSWORD,connectivity_mode:'ingress_external',allowed_cidrs:JSON.parse(process.env.CIDRS),conversation_id:c.id}));
if (step==='computes') show('computes', await call('amp_compute_list',{cluster_id:'679bc69b-83ab-42df-bd6c-cabedc7526ca',branch_id:'a9a01b2a-0856-4771-a355-7b1dcef3afbb',datapack_id:NEW,conversation_id:c.id}));
if (step==='list') { const cl = await call('amp_cluster_list',{datapack_id:NEW, conversation_id:c.id}); show('clusters', cl); }
