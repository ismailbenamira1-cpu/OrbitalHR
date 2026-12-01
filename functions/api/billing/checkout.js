import {apiReply} from '../../_shared/security.js';
// Retired billing preview: never initiate or resume checkout.
export const onRequestPost=()=>apiReply({error:'Legacy checkout retired'},503);
