// Pure configuration check; not proof of payment or authorization to activate checkout.
export function validateFoundingSchedule({schedule,subscription,priceId,start,end,live=false}){
 const fail=()=>{throw Error('Founding schedule requires review');};
 if(typeof live!=='boolean'||!/^price_[A-Za-z0-9]+$/.test(priceId||'')||!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<=0||end<=start)fail();
 if(!schedule||!subscription||schedule.livemode!==live||subscription.livemode!==live||schedule.status!=='active'||subscription.status!=='active'||schedule.end_behavior!=='cancel'||!/^sub_sched_[A-Za-z0-9]+$/.test(schedule.id||'')||!/^sub_[A-Za-z0-9]+$/.test(subscription.id||'')||schedule.subscription!==subscription.id||subscription.schedule!==schedule.id||subscription.cancel_at!==end||subscription.cancel_at_period_end!==false||subscription.collection_method!=='charge_automatically'||subscription.pending_update||subscription.pause_collection)fail();
 const p=schedule.phases?.[0],i=subscription.items?.data?.[0];
 if(schedule.phases?.length!==1||p.start_date!==start||p.end_date!==end||schedule.current_phase?.start_date!==start||schedule.current_phase?.end_date!==end||p.items?.length!==1||p.items[0].price!==priceId||p.items[0].quantity!==1||subscription.items?.has_more!==false||subscription.items.data.length!==1||i.quantity!==1||i.price?.id!==priceId||i.price.currency!=='cad'||i.price.unit_amount!==9900||i.price.recurring?.interval!=='month'||i.price.recurring?.interval_count!==1)fail();
 return true;
}
