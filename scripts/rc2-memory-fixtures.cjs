'use strict';
// Gold independently specified before the embedding experiment. Strings are
// fictional; query labels are not passed to either retrieval implementation.
exports.domains = [
 [
  ['How should we prove the fridge stayed cold while the door was broken?', 'Chiller excursion evidence', 'Retain the hourly temperature logger export and maintenance ticket.'],
  ['Who signs before a parcel with cracked glass can go out?', 'Fragile shipment release', 'The floor lead and packaging checker must approve a damaged carton before dispatch.'],
  ['Can a delivery vehicle go out if a wheel is soft?', 'Deflated tyre operating restriction', 'Quarantine the truck until the tyre pressure test is repeated.'],
  ['Where do I write down fuel left after generator shutoff?', 'Generator fuel measurement', 'Record the residual diesel level in the tank inventory sheet.'],
  ['What should I do if the pump spits air?', 'Water pump priming fault', 'Disconnect flow, prime the inlet, and call the maintenance lead if bubbles remain.'],
  ['What do I show the courier when a seal is missing?', 'Broken seal receipt', 'Show the driver the tamper-evident tape defect on the handover checklist.']
 ],
 [
  ['How often do we deliberately see if we can recover data?', 'Backup restoration drill', 'Run a restore exercise once each quarter using a synthetic copy.'],
  ['Do we keep a picture when a meter is swapped?', 'Utility meter replacement proof', 'Capture a photograph of both devices and record the closing and starting readings.'],
  ['Which record fixes a typo in a client street name?', 'Customer contact correction', 'Save a revised address in the client master record without replacing the billing snapshot.'],
  ['Where do I record why the estimate went up after approval?', 'Approved budget adjustment rationale', 'Add the reason and approver to the change register before spending.'],
  ['How long is the scratch file for a refund kept?', 'Reimbursement reconciliation retention', 'Keep the temporary worksheet until the next financial close.'],
  ['What should I save before merging duplicate supplier accounts?', 'Vendor consolidation audit', 'Export the pre-merge list along with approval of the master vendor identity.']
 ],
 [
  ['Can someone use the ceramics room when the power is cut?', 'Pottery studio outage policy', 'The hall remains closed until the ventilation circuit comes back.'],
  ['Who gets the workshop door code?', 'Training room access assignment', 'Only the instructor and site custodian receive the key sequence.'],
  ['Where do new readers wait if the main library is packed?', 'Library visitor overflow', 'Direct arrivals to the foyer bench when all indoor seats are occupied.'],
  ['What do I hand parents when the school trip is called off?', 'Excursion cancellation notice', 'Issue the guardian refund instructions and the rescheduled travel date.'],
  ['Can the intern sit in on a private team meeting?', 'Restricted project meeting attendance', 'Observers need project owner approval and must be listed in the invitation.'],
  ['How do we assign classes while the lift is out?', 'Accessible classroom reassignment', 'Move sessions involving mobility access to the ground-floor seminar room.']
 ],
 [
  ['وين أكتب قراءة خزان السولار بعد إطفاء المولّد؟','جرد الوقود المتبقي','نسجل قياس الديزل في دفتر حركة التعبئة بعد التوقف.'],
  ['شو أعمل لو الماء طلع معه فقاقيع من المضخة؟','تهيئة مضخة السحب','أغلق خط التدفق وعبئ المدخل ثم بلّغ مشرف الصيانة.'],
  ['مين يوافق على نقل الطلب إذا الزجاجة مكسورة؟','إذن تسليم شحنة تالفة','يعتمد الاستلام مسؤول التغليف ومشرف المستودع بعد توثيق الضرر.'],
  ['كيف أثبت إن التبريد ما انقطع لما خرب القفل؟','توثيق انحراف درجة حرارة البراد','نحفظ تقرير الحساس الدوري مع رقم بلاغ صيانة الباب.'],
  ['هل نطلع الشاحنة لو العجلة مهوية؟','حجز مركبة بسبب انخفاض ضغط الإطار','تُوقف سيارة النقل حتى إعادة اختبار الضغط لدى الصيانة.'],
  ['شو أسلّم للمندوب إذا الشريط على الكرتونة مقطوع؟','إثبات فض ختم الشحنة','اعرض التلف في نموذج تسليم الطرد قبل توقيع السائق.']
 ],
 [
  ['متى نجرب إذا بنقدر نرجّع الملفات اللي انمسحت؟','تمرين استعادة النسخة الاحتياطية','يُنفّذ فحص الاسترجاع على بيانات تجريبية مرة كل ثلاثة أشهر.'],
  ['بدنا نصوّر قبل ما نبدّل عداد الكهربا؟','دليل تغيير جهاز قياس الاستهلاك','التقط صورة للجهازين وسجّل القراءة الختامية والافتتاحية.'],
  ['لو اسم شارع الزبون مكتوب غلط وين أعدله؟','تصحيح عنوان العميل','يُراجع السجل الأساسي بدون تغيير صورة الفاتورة القديمة.'],
  ['إذا كلفة الشغل زادت بعد موافقة صاحب المشروع شو نوثّق؟','مبررات تعديل الميزانية المعتمدة','دوّن سبب الزيادة وصلاحية الاعتماد في سجل التعديلات قبل الصرف.'],
  ['لأي وقت بنخلي ورقة ترجيع المبلغ؟','مدة حفظ مستند تسوية الاسترداد','تبقى ورقة العمل المؤقتة حتى الإقفال المالي المقبل.'],
  ['قبل ما نوحّد حسابَي تاجر بيبيع لنا البضاعة شو لازم نحفظ؟','تدقيق دمج الموردين','صدّر السجل السابق وأرفق اعتماد الحساب المرجعي.']
 ],
 [
  ['بنقدر نستخدم قاعة الفخار لو الكهربا قاطعة؟','إغلاق مرسم الخزف أثناء الانقطاع','المكان مغلق إلى أن تستعيد دارة التهوية التغذية.'],
  ['لمين بعطي رقم مفتاح المشغل التدريبي؟','صلاحية دخول غرفة التدريب','تُرسل الشفرة فقط للمحاضر وأمين المبنى.'],
  ['إذا ما ضل كراسي جوّا المكتبة وين نخلّي القرّاء ينتظروا؟','مساحة انتظار رواد المكتبة','يوجّه القادمون إلى مقعد البهو عند اكتمال إشغال القاعة.'],
  ['شو نحكي للأهالي إذا لغينا رحلة المدرسة؟','إشعار إلغاء الزيارة الميدانية','أرسل موعد بديل وطريقة رد الرسوم إلى ولي الأمر.'],
  ['بيسمح للمتدرّب يحضر اجتماع الفريق المسكّر؟','ضوابط حضور الاجتماع السري','المراقب يحتاج موافقة صاحب المشروع وإضافة اسمه إلى الدعوة.'],
  ['كيف نرتب الدروس لما الأسناسير يخرب؟','إعادة توزيع الصفوف مراعاةً لإتاحة الحركة','تُنقل الجلسات التي تتطلب وصولًا ميسّرًا إلى القاعة في الطابق الأرضي.']
 ],
 [
  ['Does a shift volunteer need a second person to count donations?', 'Donation cash verification', 'Two independently signed counts are required before locking the cashbox.'],
  ['Can the gardener spray right before it starts raining?', 'Pesticide application weather limit', 'Postpone chemical treatment if precipitation is forecast within six hours.'],
  ['What kind of file may we send the printer for the leaflet?', 'Brochure print-ready export', 'Use PDF/X with embedded fonts and three millimeters of bleed.'],
  ['I heard a crack from the stair rail; who do I tell?', 'Loose handrail incident escalation', 'Isolate the staircase and report to the building safety officer.'],
  ['Do we call the team if the hail warning comes at night?', 'After-hours severe weather alerts', 'The night supervisor contacts field crew through the emergency tree.'],
  ['What do we bring to swap reusable meal boxes?', 'Container exchange deposit', 'Bring the original return token and a rinsed container.']
 ],
 [
  ['هل لازم شخصين يعدّوا تبرعات الصندوق؟','التحقق من النقد المستلم','يشترط توقيع مستقل على كل إحصاء قبل قفل صندوق الحملة.'],
  ['بنرش المزروعات إذا متوقع تمطر قريب؟','قيود الطقس على استعمال المبيد','أجّل المعالجة الكيميائية إذا توقّع هطول خلال ست ساعات.'],
  ['المطبعة شو بدها صيغة ملف المطويّة؟','تصدير الكتيب الجاهز للطباعة','استعمل PDF/X مع الخطوط المضمّنة وهوامش قص ثلاثة مليمترات.'],
  ['سمعت طقّة بدرابزين الدرج مين أبلّغ؟','تصعيد حادث حاجز الحماية المرتخي','اعزل السلم وأخطر مسؤول سلامة المبنى.'],
  ['لو وصل تحذير برد بالليل نخبر طاقم الميدان؟','تنبيهات الأحوال الجوية خارج الدوام','يتصل مشرف الوردية الليلية بالفريق عبر شجرة الطوارئ.'],
  ['شو ناخد معنا عشان نبدّل علب الوجبات القابلة للإعادة؟','وديعة تبادل الحاويات','أحضر قسيمة الإرجاع الأصلية والوعاء المشطوف.']
 ],
 [
  ['What if the cat in the shelter will not eat wet food?', 'Animal feeding refusal escalation', 'Log appetite decline and contact the veterinarian at the next threshold.'],
  ['Do visitors need to leave coins for the locker key?', 'Cloakroom locker deposit waiver', 'Visitors do not pay a fee for a locker token.']
 ],
 [
  ['شو نعمل لو البس بالمأوى بطل يأكل الوجبة الطرية؟','تصعيد امتناع الحيوان عن الغذاء','سجّل فقدان الشهية وراجع الطبيب البيطري عند تجاوز الحد.'],
  ['الزوار بدهم فكة عشان مفتاح خزانة الأمانات؟','إعفاء وديعة خزانة المعاطف','يحصل الزائر على الرمز دون رسم.']
 ]

 ,
 [
  ['Which surface should we test before applying the sticky labels?', 'Sticker adhesion check', 'Try a tile offcut that has the same coating as the finished counter.'],
  ['How do I get the working dog used to its new protective shoes?', 'Canine boot acclimation', 'Begin with short supervised walks and inspect the pads afterward.'],
  ['What is the allowable bend in the sheet for the sign?', 'Panel flatness tolerance', 'Reject material with more than three millimeters of bow over a meter.'],
  ['Does the old music player have to stay plugged in overnight?', 'Charging legacy audio equipment', 'Remove the cable once the battery indicator is full.'],
  ['How long can paint stay in an open tin before we discard it?', 'Coating pot life', 'Consult the mixing time and dispose of the remaining material after four hours.'],
  ['What tells me there is enough weight in the bottom of the tent?', 'Temporary shelter ballast', 'Check that each upright meets the minimum anchor mass before opening.']
 ],
 [
  ['وين أخلّي بذور المشمش لحد موعد الزراعة؟','تخزين نوى الفاكهة','توضع الحبوب في خزانة باردة جافة داخل وعاء مهواه.'],
  ['شو نوع اللاصق المسموح على كتب المعرض القديمة؟','ترميم أغلفة مقتنيات ورقية','استعمل معجون نشا خاليًا من الأحماض ولا تلصق بطاقة العرض على الغلاف.'],
  ['إذا الميكروفون بطّل يلقط الصوت اثناء الحفل وين المشكلة غالبًا؟','فحص انقطاع دخل التسجيل','استبدل كبل الإشارة أولًا ثم تحقق من جهاز المزج.'],
  ['أي لون نحط على باب الغرفة اللي فيها مواد تنظيف؟','تمييز مخزن المنظفات','تثبت علامة بنفسجية مع الرمز التحذيري خارج الباب.'],
  ['ممكن نحط طاولة السوق تحت ماسورة بتقطّر؟','اختيار موضع بسطة الفعالية','اترك ممر التصريف خاليًا ولا تضع تجهيزات تحت مجرى تسرّب.'],
  ['إذا اختفى رقم الرحلة من الشاشة هل المسافر بيروح للشباك؟','معالجة فقدان عرض بيانات المغادرة','راجع موظف البوابة باستخدام بطاقة الصعود بدل شاشة اللوبي.']
 ]
];
exports.legacy={
en:[['physician','doctor'],['courier','messenger'],['foreman','supervisor'],['dwelling','residence'],['workshop','atelier'],['raincoat','mackintosh'],['orchard','grove'],['licence','permit'],['shipment','consignment'],['blizzard','snowstorm'],['outage','blackout'],['bargain','discount']],
ar:[['طبيب','حكيم'],['نافذة','شباك'],['منضدة','طاولة'],['مظلة','شمسية'],['استراحة','فسحة'],['رصيف','ممشى'],['مقعد','كرسي'],['موقد','فرن'],['ملعب','ميدان'],['قارورة','زجاجة'],['عطب','خلل'],['نشرة','بيان']]
};
