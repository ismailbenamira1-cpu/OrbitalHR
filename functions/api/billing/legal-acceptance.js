import {handleLegalAcceptance} from '../../_shared/legal-acceptance-handler.js';
export const onRequestPost=({request,env})=>handleLegalAcceptance(request,env);
