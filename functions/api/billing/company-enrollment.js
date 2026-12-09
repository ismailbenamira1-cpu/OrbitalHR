import {handleCompanyEnrollment} from '../../_shared/company-enrollment.js';

export const onRequestPost = ({request,env}) => handleCompanyEnrollment(request,env);
