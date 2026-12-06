(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.I18N = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const D = {
    ar: {
      'app.tagline': 'افحص ملفات الصور والصوت والفيديو، أصلح التالف، وافرزها',
      'tip.lang': 'تغيير اللغة / Language', 'tip.theme': 'الوضع الليلي / النهاري',
      'engine.ready': 'المحرك جاهز', 'engine.missing': 'المحرك غير متوفر', 'engine.tip': 'مصدر ffmpeg: {src} — اضغط لإعادة الفحص', 'engine.missingTip': 'لم يتم العثور على: {p}. اضغط لإعادة المحاولة.',
      'common.cancel': 'إلغاء', 'common.close': 'إغلاق',

      'setup.dropTitle': 'اسحب المجلدات هنا', 'setup.dropSub': 'أو اختر مجلدات تحتوي على صور وصوتيات وفيديوهات لفحصها', 'setup.pick': 'اختيار مجلدات',
      'setup.whatTitle': 'ماذا تريد أن تفحص؟', 'setup.depth': 'عمق الفحص', 'setup.tolerance': 'حساسية الكشف',
      'depth.quick': 'سريع', 'depth.standard': 'متوازن', 'depth.deep': 'عميق',
      'depth.quick.desc': 'فحص بنية الملفات فقط (الترويسات، الأحجام، فهارس الفيديو). الأسرع بمراحل، لكنه قد لا يكشف تلفاً في منتصف الملف.',
      'depth.standard.desc': 'بنية الملف + فك ترميز كامل للصور والصوت + عينات من بداية ومنتصف ونهاية كل فيديو. أفضل توازن بين السرعة والدقة.',
      'depth.deep.desc': 'فك ترميز كامل لكل الملفات بما فيها الفيديو بالكامل. أدق فحص ممكن لكنه الأبطأ مع الفيديوهات الكبيرة.',
      'tol.strict': 'صارمة (أي خطأ = تالف)', 'tol.normal': 'عادية (يتسامح مع أخطاء بسيطة)', 'tol.lenient': 'متساهلة',
      'opt.recursive': 'فحص المجلدات الفرعية', 'opt.recursiveHint': 'يدخل في كل المجلدات الداخلية',
      'setup.sortTitle': 'الفرز والإخراج', 'setup.outDir': 'مجلد الإخراج', 'setup.choose': 'تغيير', 'setup.mode': 'طريقة الفرز',
      'mode.copy': 'نسخ', 'mode.move': 'نقل', 'mode.link': 'رابط صلب', 'mode.dry': 'تجربة فقط',
      'mode.copy.desc': 'ينسخ الملفات إلى مجلدات (سليم / تالف). الأصل يبقى كما هو. على أقراص APFS النسخ فوري ولا يستهلك مساحة إضافية.',
      'mode.move.desc': 'ينقل الملفات من أماكنها الأصلية إلى مجلدات الفرز. يمكنك التراجع لاحقاً من زر «تراجع».',
      'mode.link.desc': 'ينشئ روابط صلبة (فورية وبلا مساحة) داخل نفس القرص، وإن تعذر يُنسخ الملف.',
      'mode.dry.desc': 'لا يغيّر أي ملف: يعرض فقط ما سيحدث. مناسب للتجربة قبل التنفيذ الفعلي.',
      'opt.group': 'تقسيم حسب النوع', 'opt.groupHint': 'مجلدات فرعية: Images / Audio / Video',
      'opt.structure': 'الحفاظ على بنية المجلدات الأصلية', 'opt.structureHint': 'يعيد إنشاء نفس تسلسل المجلدات داخل مجلد الفرز',
      'opt.warnAs': 'الملفات ذات التحذير', 'warnas.warn': 'مجلد منفصل «تحذيرات»', 'warnas.valid': 'اعتبرها سليمة', 'warnas.corrupt': 'اعتبرها تالفة',
      'setup.extrasTitle': 'الإصلاح والإضافات الذكية',
      'opt.autoRepair': 'إصلاح الملفات التالفة تلقائياً بعد الفحص', 'opt.autoRepairHint': 'تُحفظ النسخ المصلحة في مجلد ⁦04_Repaired⁩ ولا يُمس الأصل',
      'opt.repairMode': 'قوة الإصلاح', 'rmode.safe': 'آمن (بدون إعادة ترميز)', 'rmode.balanced': 'متوازن', 'rmode.max': 'أقصى',
      'rmode.safe.desc': 'إعادة بناء الفهارس والترويسات فقط دون المساس بجودة المحتوى.',
      'rmode.balanced.desc': 'يجرب الإصلاح الآمن أولاً ثم إعادة الترميز بجودة عالية عند الحاجة.',
      'rmode.max.desc': 'كل الطرق، بما فيها حذف الصوت التالف أو استخراج الصوت وحده عند فشل الصورة.',
      'opt.hw': 'تسريع إعادة ترميز الفيديو بكرت الشاشة (VideoToolbox)', 'opt.hwHint': 'أسرع بكثير لكن الجودة أقل قليلاً — يظهر فقط إن كان متاحاً',
      'opt.dup': 'كشف الملفات المكررة', 'opt.dupHint': 'مقارنة المحتوى الفعلي (وليس الاسم) بين الملفات السليمة',
      'opt.moveDup': 'فرز المكررات في مجلد خاص', 'opt.moveDupHint': 'تبقى النسخة الأقدم وتُفرز البقية في ⁦05_Duplicates⁩',
      'opt.fixExt': 'تصحيح الامتداد الخاطئ تلقائياً', 'opt.fixExtHint': 'مثال: ملف PNG اسمه photo.jpg يُعاد تسميته photo.png',
      'opt.autoSort': 'فرز تلقائي فور انتهاء الفحص', 'opt.autoSortHint': 'يطبق طريقة الفرز المختارة بدون سؤال',
      'setup.advTitle': 'خيارات متقدمة', 'adv.workers': 'عدد المعالجات المتوازية', 'adv.timeout': 'مهلة الفحص لكل ملف', 'adv.exclude': 'مجلدات مستثناة', 'adv.minSize': 'أقل حجم (KB)', 'adv.maxSize': 'أكبر حجم (MB، 0 = بلا حد)',
      'adv.hidden': 'تضمين الملفات والمجلدات المخفية', 'adv.sniff': 'فحص الملفات بلا امتداد معروف حسب محتواها', 'adv.sniffHint': 'قد يبطئ الفحص في المجلدات الكبيرة', 'adv.mismatch': 'تنبيه عند عدم تطابق الامتداد مع المحتوى', 'adv.notify': 'إشعار عند انتهاء الفحص',
      'setup.start': 'ابدأ الفحص', 'setup.backResults': 'العودة للنتائج', 'setup.summary': '[{n}] مجلد · فحص [{depth}] · الفرز: [{mode}]',

      'phase.indexing': 'جارٍ جمع الملفات…', 'phase.checking': 'جارٍ فحص الملفات…', 'phase.paused': 'متوقف مؤقتاً', 'phase.dedup': 'جارٍ البحث عن المكررات…', 'phase.repairing': 'جارٍ إصلاح الملفات التالفة…', 'phase.sorting': 'جارٍ فرز الملفات…', 'phase.done': 'اكتمل',
      'scan.pause': 'إيقاف مؤقت', 'scan.resume': 'استئناف', 'scan.cancel': 'إلغاء', 'scan.speed': 'السرعة', 'scan.eta': 'المتبقي', 'scan.elapsed': 'المدة', 'scan.perSec': 'ملف/ث', 'scan.found': 'وُجد {n} ملف', 'scan.feedEmpty': 'ستظهر هنا أحدث الملفات التالفة فور اكتشافها',

      'cat.ok': 'سليم', 'cat.warn': 'تحذير', 'cat.corrupt': 'تالف', 'cat.skip': 'متخطّى', 'cat.error': 'تعذّرت القراءة', 'cat.repaired': 'تم إصلاحه', 'cat.repairedPartial': 'إصلاح جزئي', 'cat.dup': 'مكرر', 'cat.ext': 'امتداد خاطئ',
      'stat.total': 'الإجمالي',
      'kind.image': 'صور', 'kind.audio': 'صوت', 'kind.video': 'فيديو',
      'res.search': 'ابحث بالاسم أو المسار…  (⌘F)', 'res.allKinds': 'الكل', 'res.empty': 'لا توجد ملفات مطابقة', 'res.selected': 'محدد: {n}', 'res.showing': 'عرض {a} من {b}',
      'sort.status': 'الحالة (التالف أولاً)', 'sort.name': 'الاسم', 'sort.size': 'الحجم', 'sort.kind': 'النوع', 'sort.path': 'المسار', 'sort.scan': 'ترتيب الفحص',
      'col.name': 'الاسم', 'col.type': 'النوع', 'col.size': 'الحجم', 'col.status': 'الحالة', 'col.details': 'التفاصيل', 'col.info': 'معلومات', 'col.path': 'المسار', 'col.repaired': 'النسخة المصلحة',
      'act.sort': 'فرز الآن', 'act.repairAll': 'إصلاح كل التالف ({n})', 'act.repairSel': 'إصلاح المحدد ({n})', 'act.report': 'تقرير', 'act.undo': 'تراجع', 'act.openOut': 'فتح مجلد الإخراج', 'act.newScan': 'فحص جديد',

      'det.none': 'اختر ملفاً لعرض التفاصيل والمعاينة', 'det.multiHint': 'تم تحديد عدة ملفات (منها {bad} تالف). اختر إجراءً:', 'det.healthy': 'لا توجد مشاكل — الملف سليم.', 'det.diagnosis': 'التشخيص', 'det.info': 'معلومات الملف', 'det.raw': 'رسائل المحرك', 'det.dupOf': 'نسخة مكررة من',
      'det.repair': 'إصلاح', 'det.recheck': 'إعادة الفحص', 'det.fixExt': 'تصحيح الامتداد', 'det.reveal': 'إظهار في Finder', 'det.open': 'فتح', 'det.trash': 'نقل إلى المهملات',
      'det.noPreviewBad': 'الملف تالف — المعاينة معطلة', 'det.tryPreview': 'جرّب المعاينة', 'det.cantPlay': 'تعذّر تشغيل المعاينة',
      'info.format': 'الصيغة', 'info.resolution': 'الأبعاد', 'info.duration': 'المدة', 'info.vcodec': 'ترميز الفيديو', 'info.acodec': 'ترميز الصوت', 'info.fps': 'الإطارات/ث', 'info.bitrate': 'معدل البت', 'info.sampleRate': 'معدل العينة', 'info.channels': 'القنوات', 'info.size': 'الحجم',
      'rep.okTitle': 'تم الإصلاح بنجاح', 'rep.partialTitle': 'إصلاح جزئي', 'rep.failTitle': 'تعذّر الإصلاح', 'rep.method': 'الطريقة', 'rep.recovered': 'استُرجع {p}% من المحتوى',
      'rep.partialHint': 'الملف المصلح يعمل لكن قد ينقصه جزء من المحتوى الأصلي.', 'rep.partialImgHint': 'قد يظهر جزء من الصورة رمادياً أو مشوهاً لأن بياناتها مبتورة.',
      'rep.failHint': 'لم تنجح أي طريقة آلية. جرّب «قوة الإصلاح: أقصى» من الإعدادات أو راجع رسائل المحرك أعلاه.',
      'rep.noMoovHint': 'ملف MP4 بلا فهرس (moov) — لا يمكن استرجاعه بدون ملف مرجعي سليم من نفس الكاميرا (أداة مثل untrunc).',
      'rep.okShort': 'أُصلح: {s}', 'rep.partialShort': 'إصلاح جزئي: {s}',
      'strat.carve': 'قص البيانات الزائدة قبل الترويسة', 'strat.jpeg-eoi': 'إصلاح نهاية JPEG', 'strat.png-rebuild': 'إعادة بناء مقاطع PNG', 'strat.tolerant-image': 'إعادة ترميز مع تجاهل الأخطاء', 'strat.wav-header': 'إصلاح ترويسة WAV',
      'strat.audio-remux': 'إعادة تغليف الصوت', 'strat.audio-reencode': 'إعادة ترميز الصوت', 'strat.audio-wav': 'استخراج الصوت إلى WAV', 'strat.video-remux': 'إعادة تغليف الفيديو وبناء الفهرس', 'strat.video-reencode': 'إعادة ترميز الفيديو (H.264)',
      'strat.video-reencode-noaudio': 'إعادة ترميز بدون الصوت', 'strat.extract-audio': 'استخراج المسار الصوتي فقط', 'strat.error': 'خطأ',

      'job.repairing': 'جارٍ الإصلاح ({a}/{b})', 'job.sorting': 'جارٍ الفرز ({a}/{b})', 'job.step': 'المحاولة {i}/{n}: {s}',
      'sort.title': 'تأكيد الفرز', 'sort.dryTitle': 'معاينة الفرز (تجربة)', 'sort.run': 'نفّذ الفرز', 'sort.dryRun': 'حسناً', 'sort.moveWarn': 'سيتم نقل الملفات من أماكنها الأصلية. يمكنك التراجع لاحقاً من زر «تراجع».',
      'undo.title': 'التراجع عن عمليات الفرز', 'undo.desc': 'يعيد الملفات المنقولة إلى أماكنها الأصلية، ويحذف النسخ التي أُنشئت (الأصل لا يُمس).', 'undo.none': 'لا توجد عمليات فرز سابقة في مجلد الإخراج.', 'undo.files': '{n} ملف', 'undo.done': 'تم التراجع', 'undo.result': 'أُعيد {a} ملف، وحُذفت {b} نسخة',
      'confirm.trash': 'سيتم نقل {n} ملف إلى سلة المهملات. يمكنك استعادتها من هناك.',
      'report.html': 'تقرير HTML', 'report.csv': 'جدول CSV (Excel)', 'report.json': 'بيانات JSON', 'report.problems': 'تقرير HTML للمشاكل فقط', 'report.files': 'ملف',

      'toast.scanDone': 'اكتمل فحص {n} ملف خلال {t}', 'toast.cancelled': 'تم إيقاف الفحص — النتائج الجزئية محفوظة', 'toast.rechecked': 'أُعيد فحص {n} ملف', 'toast.fixedExt': 'تم تصحيح امتداد {n} ملف', 'toast.trashed': 'نُقل {n} ملف إلى المهملات',
      'toast.nothingToRepair': 'لا توجد ملفات تحتاج إصلاحاً', 'toast.nothingToSort': 'لا يوجد ما يُفرز', 'toast.repairDone': 'انتهى الإصلاح: نجح {a} وفشل {b}', 'toast.sortDone': 'تم فرز {a} ملف (فشل {b})', 'toast.dryDone': 'تجربة فقط: {n} ملف كان سيُفرز', 'toast.reportSaved': 'تم حفظ التقرير ({n} ملف)',
      'err.NO_SOURCES': 'أضف مجلداً واحداً على الأقل', 'err.NO_KINDS': 'اختر نوعاً واحداً على الأقل (صور / صوت / فيديو)', 'err.NO_FFMPEG': 'محرك ffmpeg غير متوفر — راجع شريط الحالة أعلى الشاشة', 'err.BUSY': 'هناك عملية قيد التنفيذ، انتظر انتهاءها', 'err.NO_OUTDIR': 'حدد مجلد الإخراج', 'err.NO_JOURNAL': 'لا يوجد سجل للتراجع',

      'r.EMPTY_FILE': 'الملف فارغ (0 بايت)', 'r.NOT_MEDIA_TEXT': 'المحتوى نص أو صفحة ويب (غالباً تنزيل فاشل) وليس وسائط', 'r.ZERO_FILLED': 'الملف مملوء بأصفار (تنزيل أو نسخ غير مكتمل)', 'r.BAD_HEADER': 'ترويسة الملف غير معروفة أو تالفة', 'r.UNKNOWN_TYPE': 'نوع غير معروف',
      'r.EXT_MISMATCH': 'الامتداد (.{actual}) لا يطابق المحتوى الحقيقي (.{expected})',
      'r.JPEG_BAD_MARKER': 'بنية JPEG تالفة (علامة غير صالحة)', 'r.JPEG_EARLY_EOI': 'JPEG ينتهي قبل بيانات الصورة', 'r.JPEG_BAD_SEGMENT': 'مقطع JPEG تالف', 'r.JPEG_TRUNCATED_HEADER': 'ترويسة JPEG مبتورة', 'r.JPEG_NO_SOF': 'JPEG بلا معلومات أبعاد', 'r.JPEG_NO_SCAN': 'JPEG بلا بيانات صورة', 'r.JPEG_NO_EOI': 'نهاية JPEG مفقودة (الصورة مبتورة غالباً)',
      'r.TAIL_ZEROED': 'نهاية الملف أصفار ({bytes} بايت) — تنزيل غير مكتمل غالباً', 'r.ZERO_DIMENSIONS': 'أبعاد الصورة/الفيديو صفرية',
      'r.PNG_TOO_SMALL': 'ملف PNG صغير جداً', 'r.PNG_BAD_CHUNK': 'مقطع PNG تالف', 'r.PNG_NO_IHDR': 'PNG بلا ترويسة صالحة', 'r.PNG_TRUNCATED': 'ملف PNG مبتور (مقطع {chunk})', 'r.PNG_CRC': 'أخطاء CRC في {count} مقطع PNG ({chunk})', 'r.PNG_NO_DATA': 'PNG بلا بيانات صورة', 'r.PNG_NO_IEND': 'نهاية PNG مفقودة',
      'r.GIF_BAD_HEADER': 'ترويسة GIF تالفة', 'r.GIF_NO_TRAILER': 'نهاية GIF مفقودة (قد يكون مبتوراً)', 'r.WEBP_TOO_SMALL': 'ملف WebP صغير جداً', 'r.WEBP_TRUNCATED': 'ملف WebP مبتور', 'r.WEBP_BAD_CHUNK': 'مقطع WebP غير صالح', 'r.BMP_TOO_SMALL': 'ملف BMP صغير جداً', 'r.BMP_TRUNCATED': 'ملف BMP مبتور',
      'r.MP4_BAD_BOX': 'بنية الحاويات (MP4/MOV) تالفة عند الموضع {at}', 'r.MP4_NO_FTYP': 'ترويسة MP4 غير معتادة', 'r.MP4_NO_MOOV': 'فهرس الفيديو (moov) مفقود — الملف لا يُشغَّل', 'r.MP4_TRUNCATED_MOOV': 'فهرس الفيديو (moov) مبتور', 'r.MP4_NO_MDAT': 'بيانات الوسائط (mdat) مفقودة',
      'r.TRUNCATED_FILE': 'الملف مبتور — أصغر من حجمه المعلن (مقطع {chunk})',
      'r.WAV_TOO_SMALL': 'ملف WAV صغير جداً', 'r.WAV_BAD_CHUNK': 'مقطع WAV تالف', 'r.WAV_NO_FMT': 'WAV بلا وصف للصيغة', 'r.WAV_NO_DATA': 'WAV بلا بيانات صوت', 'r.WAV_BAD_FMT': 'بيانات صيغة WAV غير صالحة', 'r.WAV_UNSET_SIZE': 'حجم بيانات WAV غير مضبوط في الترويسة', 'r.WAV_TRUNCATED': 'ملف WAV مبتور (البيانات أقل من المعلن)', 'r.WAV_RIFF_SIZE': 'حجم RIFF في الترويسة لا يطابق الملف',
      'r.AVI_TOO_SMALL': 'ملف AVI صغير جداً', 'r.AVI_NO_HDRL': 'ترويسة AVI تالفة', 'r.OGG_NO_EOS': 'نهاية ملف OGG مفقودة (قد يكون مبتوراً)', 'r.FLAC_NO_STREAMINFO': 'FLAC بلا معلومات التدفق', 'r.FLAC_BAD_STREAMINFO': 'معلومات FLAC غير صالحة', 'r.MKV_BAD_HEADER': 'ترويسة MKV/WebM تالفة', 'r.MKV_NO_SEGMENT': 'MKV بلا مقطع بيانات',
      'r.DECODE_ERRORS': 'أخطاء أثناء فك الترميز ({count}) — المحتوى تالف', 'r.DECODE_FAILED': 'فشل فك ترميز الملف', 'r.DECODE_TIMEOUT': 'انتهت مهلة الفحص قبل اكتماله (زد المهلة من الإعدادات المتقدمة)', 'r.DECODE_SKIPPED': 'تم فحص البنية فقط (لا يدعم المحرك فك هذه الصيغة)', 'r.MINOR_ERRORS': 'أخطاء بسيطة ({count}) — يعمل غالباً مع عيوب طفيفة',
      'r.PROBE_TIMEOUT': 'انتهت مهلة قراءة معلومات الملف', 'r.PROBE_ERRORS': 'تحذيرات أثناء قراءة الملف ({count})', 'r.NO_STREAMS': 'لا توجد مسارات صوت أو فيديو قابلة للقراءة', 'r.UNRECOGNIZED_FORMAT': 'صيغة غير معروفة أو تالفة', 'r.NO_VIDEO_STREAM': 'لا يوجد مسار فيديو (صوت فقط)', 'r.NO_AUDIO_STREAM': 'لا يوجد مسار صوت', 'r.NO_DURATION': 'المدة غير معروفة',
      'r.SHORT_STREAM': 'المحتوى الفعلي أقصر من المعلن (يوجد {ratio}% فقط)', 'r.READ_ERROR': 'تعذّرت قراءة الملف: {msg}',
    },
    en: {
      'app.tagline': 'Scan images, audio and video — repair what is broken, sort the rest',
      'tip.lang': 'Language / تغيير اللغة', 'tip.theme': 'Dark / light theme',
      'engine.ready': 'Engine ready', 'engine.missing': 'Engine missing', 'engine.tip': 'ffmpeg source: {src} — click to re-check', 'engine.missingTip': 'Not found: {p}. Click to retry.',
      'common.cancel': 'Cancel', 'common.close': 'Close',

      'setup.dropTitle': 'Drop folders here', 'setup.dropSub': 'or choose folders containing images, audio and video to scan', 'setup.pick': 'Choose folders',
      'setup.whatTitle': 'What to scan', 'setup.depth': 'Scan depth', 'setup.tolerance': 'Detection sensitivity',
      'depth.quick': 'Quick', 'depth.standard': 'Balanced', 'depth.deep': 'Deep',
      'depth.quick.desc': 'Structure checks only (headers, sizes, video indexes). Much faster, but may miss damage in the middle of a file.',
      'depth.standard.desc': 'Structure + full decode of images and audio + samples from the start, middle and end of every video. Best speed/accuracy trade-off.',
      'depth.deep.desc': 'Full decode of everything, including entire videos. Most accurate, slowest on large videos.',
      'tol.strict': 'Strict (any error = corrupt)', 'tol.normal': 'Normal (tolerates minor glitches)', 'tol.lenient': 'Lenient',
      'opt.recursive': 'Scan subfolders', 'opt.recursiveHint': 'Goes into every nested folder',
      'setup.sortTitle': 'Sorting & output', 'setup.outDir': 'Output folder', 'setup.choose': 'Change', 'setup.mode': 'Sort method',
      'mode.copy': 'Copy', 'mode.move': 'Move', 'mode.link': 'Hard link', 'mode.dry': 'Dry run',
      'mode.copy.desc': 'Copies files into Valid / Corrupt folders. Originals stay untouched. On APFS, copies are instant and take no extra space.',
      'mode.move.desc': 'Moves files out of their original places into the sorted folders. You can undo later with the Undo button.',
      'mode.link.desc': 'Creates hard links (instant, no extra space) on the same disk; falls back to a copy if impossible.',
      'mode.dry.desc': 'Changes nothing: only shows what would happen. Good for trying things out first.',
      'opt.group': 'Group by type', 'opt.groupHint': 'Subfolders: Images / Audio / Video',
      'opt.structure': 'Keep original folder structure', 'opt.structureHint': 'Recreates the same folder tree inside the sorted folders',
      'opt.warnAs': 'Files with warnings', 'warnas.warn': 'Separate “Warnings” folder', 'warnas.valid': 'Treat as valid', 'warnas.corrupt': 'Treat as corrupt',
      'setup.extrasTitle': 'Repair & smart extras',
      'opt.autoRepair': 'Auto-repair corrupt files after the scan', 'opt.autoRepairHint': 'Repaired copies go to 04_Repaired; originals are never modified',
      'opt.repairMode': 'Repair strength', 'rmode.safe': 'Safe (no re-encoding)', 'rmode.balanced': 'Balanced', 'rmode.max': 'Maximum',
      'rmode.safe.desc': 'Only rebuilds indexes and headers; content quality is untouched.',
      'rmode.balanced.desc': 'Tries the safe repair first, then high-quality re-encoding when needed.',
      'rmode.max.desc': 'Every method, including dropping broken audio or extracting audio alone when the picture fails.',
      'opt.hw': 'Hardware-accelerated video re-encode (VideoToolbox)', 'opt.hwHint': 'Much faster, slightly lower quality — only shown when available',
      'opt.dup': 'Detect duplicate files', 'opt.dupHint': 'Compares real content (not names) among healthy files',
      'opt.moveDup': 'Sort duplicates into their own folder', 'opt.moveDupHint': 'Oldest copy stays; the rest go to 05_Duplicates',
      'opt.fixExt': 'Auto-fix wrong extensions', 'opt.fixExtHint': 'e.g. a PNG named photo.jpg becomes photo.png',
      'opt.autoSort': 'Sort automatically when the scan finishes', 'opt.autoSortHint': 'Applies the chosen sort method without asking',
      'setup.advTitle': 'Advanced options', 'adv.workers': 'Parallel workers', 'adv.timeout': 'Per-file timeout', 'adv.exclude': 'Excluded folders', 'adv.minSize': 'Min size (KB)', 'adv.maxSize': 'Max size (MB, 0 = no limit)',
      'adv.hidden': 'Include hidden files and folders', 'adv.sniff': 'Inspect files with unknown extensions by content', 'adv.sniffHint': 'May slow down big folders', 'adv.mismatch': 'Flag extension / content mismatch', 'adv.notify': 'Notify when the scan finishes',
      'setup.start': 'Start scan', 'setup.backResults': 'Back to results', 'setup.summary': '[{n}] folder(s) · [{depth}] scan · sort: [{mode}]',

      'phase.indexing': 'Collecting files…', 'phase.checking': 'Scanning files…', 'phase.paused': 'Paused', 'phase.dedup': 'Looking for duplicates…', 'phase.repairing': 'Repairing corrupt files…', 'phase.sorting': 'Sorting files…', 'phase.done': 'Done',
      'scan.pause': 'Pause', 'scan.resume': 'Resume', 'scan.cancel': 'Cancel', 'scan.speed': 'Speed', 'scan.eta': 'Remaining', 'scan.elapsed': 'Elapsed', 'scan.perSec': 'files/s', 'scan.found': '{n} files found', 'scan.feedEmpty': 'The latest corrupt files will show up here as they are found',

      'cat.ok': 'Valid', 'cat.warn': 'Warning', 'cat.corrupt': 'Corrupt', 'cat.skip': 'Skipped', 'cat.error': 'Unreadable', 'cat.repaired': 'Repaired', 'cat.repairedPartial': 'Partly repaired', 'cat.dup': 'Duplicate', 'cat.ext': 'Wrong extension',
      'stat.total': 'Total',
      'kind.image': 'Images', 'kind.audio': 'Audio', 'kind.video': 'Video',
      'res.search': 'Search by name or path…  (⌘F)', 'res.allKinds': 'All', 'res.empty': 'No matching files', 'res.selected': 'Selected: {n}', 'res.showing': 'Showing {a} of {b}',
      'sort.status': 'Status (corrupt first)', 'sort.name': 'Name', 'sort.size': 'Size', 'sort.kind': 'Type', 'sort.path': 'Path', 'sort.scan': 'Scan order',
      'col.name': 'Name', 'col.type': 'Type', 'col.size': 'Size', 'col.status': 'Status', 'col.details': 'Details', 'col.info': 'Info', 'col.path': 'Path', 'col.repaired': 'Repaired copy',
      'act.sort': 'Sort now', 'act.repairAll': 'Repair all corrupt ({n})', 'act.repairSel': 'Repair selected ({n})', 'act.report': 'Report', 'act.undo': 'Undo', 'act.openOut': 'Open output folder', 'act.newScan': 'New scan',

      'det.none': 'Select a file to see details and preview', 'det.multiHint': 'Several files selected ({bad} corrupt). Choose an action:', 'det.healthy': 'No problems found — the file is healthy.', 'det.diagnosis': 'Diagnosis', 'det.info': 'File info', 'det.raw': 'Engine messages', 'det.dupOf': 'Duplicate of',
      'det.repair': 'Repair', 'det.recheck': 'Re-check', 'det.fixExt': 'Fix extension', 'det.reveal': 'Show in Finder', 'det.open': 'Open', 'det.trash': 'Move to Trash',
      'det.noPreviewBad': 'File is corrupt — preview disabled', 'det.tryPreview': 'Try preview', 'det.cantPlay': 'Preview could not be played',
      'info.format': 'Format', 'info.resolution': 'Dimensions', 'info.duration': 'Duration', 'info.vcodec': 'Video codec', 'info.acodec': 'Audio codec', 'info.fps': 'Frame rate', 'info.bitrate': 'Bitrate', 'info.sampleRate': 'Sample rate', 'info.channels': 'Channels', 'info.size': 'Size',
      'rep.okTitle': 'Repaired successfully', 'rep.partialTitle': 'Partly repaired', 'rep.failTitle': 'Repair failed', 'rep.method': 'Method', 'rep.recovered': '{p}% of the content recovered',
      'rep.partialHint': 'The repaired file works but may be missing part of the original content.', 'rep.partialImgHint': 'Part of the image may look grey or distorted because its data was cut off.',
      'rep.failHint': 'No automatic method worked. Try “Repair strength: Maximum” in settings or check the engine messages above.',
      'rep.noMoovHint': 'MP4 without its index (moov) — it cannot be recovered without a healthy reference file from the same camera (a tool like untrunc).',
      'rep.okShort': 'Repaired: {s}', 'rep.partialShort': 'Partly repaired: {s}',
      'strat.carve': 'Trim junk before the header', 'strat.jpeg-eoi': 'Fix JPEG ending', 'strat.png-rebuild': 'Rebuild PNG chunks', 'strat.tolerant-image': 'Re-encode ignoring errors', 'strat.wav-header': 'Fix WAV header',
      'strat.audio-remux': 'Re-wrap audio', 'strat.audio-reencode': 'Re-encode audio', 'strat.audio-wav': 'Extract audio to WAV', 'strat.video-remux': 'Re-wrap video & rebuild index', 'strat.video-reencode': 'Re-encode video (H.264)',
      'strat.video-reencode-noaudio': 'Re-encode without audio', 'strat.extract-audio': 'Extract audio track only', 'strat.error': 'Error',

      'job.repairing': 'Repairing ({a}/{b})', 'job.sorting': 'Sorting ({a}/{b})', 'job.step': 'Attempt {i}/{n}: {s}',
      'sort.title': 'Confirm sorting', 'sort.dryTitle': 'Sort preview (dry run)', 'sort.run': 'Run sort', 'sort.dryRun': 'OK', 'sort.moveWarn': 'Files will be moved out of their original places. You can undo later with the Undo button.',
      'undo.title': 'Undo sorting', 'undo.desc': 'Moves files back to their original places and removes the copies that were created (originals are never touched).', 'undo.none': 'No previous sort operations found in the output folder.', 'undo.files': '{n} files', 'undo.done': 'undone', 'undo.result': '{a} files restored, {b} copies removed',
      'confirm.trash': '{n} file(s) will be moved to the Trash. You can restore them from there.',
      'report.html': 'HTML report', 'report.csv': 'CSV table (Excel)', 'report.json': 'JSON data', 'report.problems': 'HTML report — problems only', 'report.files': 'files',

      'toast.scanDone': 'Scanned {n} files in {t}', 'toast.cancelled': 'Scan stopped — partial results kept', 'toast.rechecked': '{n} file(s) re-checked', 'toast.fixedExt': 'Fixed the extension of {n} file(s)', 'toast.trashed': '{n} file(s) moved to Trash',
      'toast.nothingToRepair': 'No files need repair', 'toast.nothingToSort': 'Nothing to sort', 'toast.repairDone': 'Repair finished: {a} succeeded, {b} failed', 'toast.sortDone': 'Sorted {a} files ({b} failed)', 'toast.dryDone': 'Dry run: {n} files would be sorted', 'toast.reportSaved': 'Report saved ({n} files)',
      'err.NO_SOURCES': 'Add at least one folder', 'err.NO_KINDS': 'Pick at least one type (images / audio / video)', 'err.NO_FFMPEG': 'The ffmpeg engine is missing — see the status chip at the top', 'err.BUSY': 'A job is already running — wait for it to finish', 'err.NO_OUTDIR': 'Choose an output folder', 'err.NO_JOURNAL': 'No journal to undo',

      'r.EMPTY_FILE': 'File is empty (0 bytes)', 'r.NOT_MEDIA_TEXT': 'Content is text or a web page (likely a failed download), not media', 'r.ZERO_FILLED': 'File is filled with zeros (incomplete download or copy)', 'r.BAD_HEADER': 'Unknown or damaged file header', 'r.UNKNOWN_TYPE': 'Unknown type',
      'r.EXT_MISMATCH': 'Extension (.{actual}) does not match the real content (.{expected})',
      'r.JPEG_BAD_MARKER': 'Broken JPEG structure (invalid marker)', 'r.JPEG_EARLY_EOI': 'JPEG ends before any image data', 'r.JPEG_BAD_SEGMENT': 'Broken JPEG segment', 'r.JPEG_TRUNCATED_HEADER': 'JPEG header is cut off', 'r.JPEG_NO_SOF': 'JPEG has no dimension info', 'r.JPEG_NO_SCAN': 'JPEG has no image data', 'r.JPEG_NO_EOI': 'JPEG end marker missing (image probably cut off)',
      'r.TAIL_ZEROED': 'File ends with zeros ({bytes} bytes) — likely an incomplete download', 'r.ZERO_DIMENSIONS': 'Image/video dimensions are zero',
      'r.PNG_TOO_SMALL': 'PNG file is too small', 'r.PNG_BAD_CHUNK': 'Broken PNG chunk', 'r.PNG_NO_IHDR': 'PNG has no valid header', 'r.PNG_TRUNCATED': 'PNG is cut off ({chunk} chunk)', 'r.PNG_CRC': 'CRC errors in {count} PNG chunk(s) ({chunk})', 'r.PNG_NO_DATA': 'PNG has no image data', 'r.PNG_NO_IEND': 'PNG end chunk missing',
      'r.GIF_BAD_HEADER': 'Broken GIF header', 'r.GIF_NO_TRAILER': 'GIF end marker missing (may be cut off)', 'r.WEBP_TOO_SMALL': 'WebP file is too small', 'r.WEBP_TRUNCATED': 'WebP file is cut off', 'r.WEBP_BAD_CHUNK': 'Invalid WebP chunk', 'r.BMP_TOO_SMALL': 'BMP file is too small', 'r.BMP_TRUNCATED': 'BMP file is cut off',
      'r.MP4_BAD_BOX': 'Broken container (MP4/MOV) structure at offset {at}', 'r.MP4_NO_FTYP': 'Unusual MP4 header', 'r.MP4_NO_MOOV': 'Video index (moov) is missing — file cannot play', 'r.MP4_TRUNCATED_MOOV': 'Video index (moov) is cut off', 'r.MP4_NO_MDAT': 'Media data (mdat) is missing',
      'r.TRUNCATED_FILE': 'File is cut off — smaller than its declared size ({chunk} box)',
      'r.WAV_TOO_SMALL': 'WAV file is too small', 'r.WAV_BAD_CHUNK': 'Broken WAV chunk', 'r.WAV_NO_FMT': 'WAV has no format description', 'r.WAV_NO_DATA': 'WAV has no audio data', 'r.WAV_BAD_FMT': 'Invalid WAV format data', 'r.WAV_UNSET_SIZE': 'WAV data size is not set in the header', 'r.WAV_TRUNCATED': 'WAV is cut off (data shorter than declared)', 'r.WAV_RIFF_SIZE': 'RIFF size in the header does not match the file',
      'r.AVI_TOO_SMALL': 'AVI file is too small', 'r.AVI_NO_HDRL': 'Broken AVI header', 'r.OGG_NO_EOS': 'OGG end marker missing (may be cut off)', 'r.FLAC_NO_STREAMINFO': 'FLAC has no stream info', 'r.FLAC_BAD_STREAMINFO': 'Invalid FLAC stream info', 'r.MKV_BAD_HEADER': 'Broken MKV/WebM header', 'r.MKV_NO_SEGMENT': 'MKV has no data segment',
      'r.DECODE_ERRORS': 'Decoding errors ({count}) — content is damaged', 'r.DECODE_FAILED': 'Decoding the file failed', 'r.DECODE_TIMEOUT': 'Scan timed out before finishing (raise the timeout in advanced options)', 'r.DECODE_SKIPPED': 'Structure checked only (engine cannot decode this format)', 'r.MINOR_ERRORS': 'Minor errors ({count}) — probably plays with small glitches',
      'r.PROBE_TIMEOUT': 'Reading file info timed out', 'r.PROBE_ERRORS': 'Warnings while reading the file ({count})', 'r.NO_STREAMS': 'No readable audio or video streams', 'r.UNRECOGNIZED_FORMAT': 'Unrecognized or damaged format', 'r.NO_VIDEO_STREAM': 'No video stream (audio only)', 'r.NO_AUDIO_STREAM': 'No audio stream', 'r.NO_DURATION': 'Duration unknown',
      'r.SHORT_STREAM': 'Actual content is shorter than declared (only {ratio}% present)', 'r.READ_ERROR': 'Could not read the file: {msg}',
    },
  };
  const FOLDERS = { ok: '01_Valid', warn: '02_Warnings', corrupt: '03_Corrupt', repaired: '04_Repaired', dup: '05_Duplicates' };

  function fill(s, a) {
    if (!a) return s;
    return s.replace(/\{(\w+)\}/g, (m, k) => (a[k] !== undefined ? a[k] : m));
  }
  function t(lang, key, args) {
    const s = (D[lang] && D[lang][key]) || D.en[key] || D.ar[key];
    return s === undefined ? key : fill(s, args);
  }
  function reason(lang, r) {
    const args = Object.assign({}, r.args);
    if (args.line) args.line = String(args.line).slice(0, 120);
    const key = `r.${r.code}`;
    const s = (D[lang] && D[lang][key]) || D.en[key];
    return s === undefined ? r.code : fill(s, args);
  }
  return { t, reason, D, folderOf: (k) => FOLDERS[k] };
});
