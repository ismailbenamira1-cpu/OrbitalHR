function matchesAttempt(phase,{attemptId}) {
 return phase?.metadata?.orbital_attempt_id===attemptId&&phase.metadata.orbital_plan==='founding';
}

export function isPendingFoundingSchedule(schedule,attempt) {
 const phase=schedule.phases?.[0];
 return schedule.livemode===false&&schedule.customer===attempt.customerId&&
  schedule.status==='not_started'&&schedule.subscription===null&&schedule.current_phase===null&&
  /^sub_sched_[A-Za-z0-9]+$/.test(schedule.id||'')&&schedule.end_behavior==='cancel'&&
  schedule.phases?.length===1&&matchesAttempt(phase,attempt)&&
  phase.start_date===attempt.start&&phase.end_date===attempt.end&&phase.trial_end==null&&
  phase.items?.length===1&&phase.items[0].price===attempt.priceId&&phase.items[0].quantity===1&&
  (phase.collection_method??schedule.default_settings?.collection_method)==='charge_automatically'&&
  (phase.default_payment_method??schedule.default_settings?.default_payment_method)===attempt.paymentMethodId;
}

export function hasFoundingPhase(schedule,attempt) {
 return schedule.phases?.length===1&&matchesAttempt(schedule.phases[0],attempt);
}
