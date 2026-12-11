# قرار المعمارية المقترح لـ NEXUS V0.5

هذه مراجعة وتوصيات للاعتماد، وليست إعلانًا عن دمج الأدوات أو اختبارها. لم أجد النص الحرفي لـ«Mohannad Development Stack V2.0» في البحث الموجّه في Library وDrive والمحادثات والمستودعات المتاحة. التقييم أدناه يستند إلى [معمارية NEXUS](ARCHITECTURE.md) و[الذاكرة](MEMORY_SYSTEM.md) و[حدود الثقة](SECURITY_MODEL.md) والأدوات التي سمّاها مهند؛ مطابقة بنود المرجع نفسه تبقى غير متحققة.

## قرار V0.5: إبقاء النواة المحلية

لا نستبدل محرك الحالات ولا نقاط الموافقة البشرية ولا سجل الأحداث والاستعادة. يبقى SQLite/WAL مصدر الحقيقة على الجهاز، وواجهة VS Code واجهة عرض وأوامر، وOllama مزودًا محليًا. الموافقات لا تعني أن الكود نُفّذ، ولا تستطيع المخرجات أو التكاملات الخارجية تحريك المهمة أو تشغيل الكود بنفسها. الذاكرة المتحققة الآن هي استمرار حالة العمل والمسودات والموافقات؛ البحث النصي FTS5 خيار لاحق، وليس ذاكرة دلالية منفّذة.

| الأداة | متى تفيد | القرار |
|---|---|---|
| [Playwright](https://playwright.dev/docs/trace-viewer) ([Apache-2.0](https://raw.githubusercontent.com/microsoft/playwright/main/LICENSE)) | اختبارات واجهة عربي/إنجليزي ولقطات وTrace للموافقات والاستعادة. | مرشح الدمج الأول كاعتماد تطوير فقط. [عزل سياق المتصفح](https://playwright.dev/docs/browser-contexts) ليس صندوقًا آمنًا لتشغيل كود مولّد، ولا يعوّض اختبار VS Code الأصلي. |
| [Docker Engine](https://docs.docker.com/engine/) | تثبيت نسخ التبعيات وتكرار اختبارات التكامل على بيئة تدعمه. | اختياري على عامل سحابي يسمح بذلك؛ [Rootless](https://docs.docker.com/engine/security/rootless/) له متطلبات ولا يزيل قيود المنصة. لا وضع privileged ولا ربط Docker socket ولا أسرار المستخدم. [Docker Desktop](https://docs.docker.com/subscription-billing/desktop-license/) له شروط ترخيص منفصلة. |
| [Supabase](https://supabase.com/docs/guides/self-hosting) | هوية مشتركة ومزامنة عندما يثبت احتياج أكثر من مستخدم أو جهاز. | مؤجّل؛ تجربة منفصلة لسياسات [RLS](https://supabase.com/docs/guides/database/postgres/row-level-security) وعزل المشاريع وتعارض المزامنة والنسخ والاستعادة. لا استبدال دفعي لـ SQLite. الاستضافة الذاتية لا تلغي كلفة التشغيل والصيانة. |
| [n8n](https://support.n8n.io/article/can-i-use-your-license-for-my-use-case) | إشعارات أو تكاملات داخلية بعد اعتماد أحداث محددة. | اختياري خارج النواة. ترخيص Sustainable Use ليس ترخيصًا مفتوحًا بلا قيود على التضمين أو تقديمه إلى العملاء؛ راجع حالة الاستخدام قبل التوزيع. |
| [Dify](https://raw.githubusercontent.com/langgenius/dify/main/LICENSE) | تجارب مقارنة للنماذج وتدفقات RAG على بيانات اصطناعية. | مختبر منفصل فقط. رخصة Apache معدّلة بشروط منها تعدد المستأجرين والعلامة؛ لا يُسلّم مفاتيح الموافقات أو الحالة، ولا يُدمج في التوزيع قبل مراجعة الرخصة. |
| [Qdrant](https://qdrant.tech/documentation/quick_start/) ([Apache-2.0](https://raw.githubusercontent.com/qdrant/qdrant/master/LICENSE)) | استرجاع دلالي إذا فشل البحث المحلي النصي في الوصول للوثائق المناسبة. | مؤجّل إلى قياس recall@5 وp95 على مجموعة عربية/إنجليزية مع صفر استرجاع عابر للمشاريع. يبقى فهرسًا قابلًا لإعادة البناء، لا مصدر الحقيقة. راجع [فلترة البيانات](https://qdrant.tech/documentation/search/filtering/). |

## إضافة VS Code أم تطبيق مستقل متعدد المنصات؟

| | VS Code Desktop | تطبيق Windows/macOS/Linux مستقل |
|---|---|---|
| لمن؟ | مطوّر يعمل أصلًا على مشاريع داخل IDE. | مستخدم لا يستعمل VS Code أو يحتاج تجربة تشغيل مستقلة. |
| المكسب | إعادة استخدام مساحة العمل والأوامر ومقارنة المحاولات؛ دورة إصدار أخف. | واجهة وتثبيت مستقلان، وتحكم أكبر في الجلسات والتنقل. |
| العبء | تنشيط Extension Host شرط، ويتطلب Node وSQLite. [VS Code Web](https://code.visualstudio.com/api/extension-guides/web-extensions) لا يوفر واجهات Node نفسها. | تغليف وتوقيع وتحديثات وأذونات وQA لكل نظام؛ فصل حدود الثقة مسؤولية التطبيق. |
| المسار الفني | [اختبار Microsoft الرسمي](https://code.visualstudio.com/api/working-with-extensions/testing-extension) في مضيف سحابي يدعم IPC وواجهة رسومية. | [Electron](https://www.electronjs.org/docs/latest/tutorial/process-model) أقصر لإعادة استخدام TypeScript وNode لكنه يشحن Chromium وNode. [Tauri](https://tauri.app/concept/process-model/) يعتمد WebView النظام ويتطلب Rust أو عملية جانبية لمحرك Node الحالي؛ لا نفترض التكافؤ بين الأنظمة. |

**التوصية:** احتفظ بإضافة VS Code في V0.5. بعد نجاح اختبار التنشيط الأصلي ووجود طلب حقيقي من مستخدمين خارج IDE، افصل واجهات المضيف عن محرك TypeScript وأعد اختبار نفس مسار الموافقة في نموذج Electron صغير. قارن Tauri عند ثبوت أن الحجم أو استهلاك الذاكرة يبرّر كلفة المنصة. لا إعادة كتابة ولا مزامنة سحابية إلزامية قبل قرار منفصل.
