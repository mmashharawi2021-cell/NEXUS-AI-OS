# سجل الأدلة المرجعية

- [Linux RC1 تشغيل 48872763791](https://github.com/mmashharawi2021-cell/NEXUS-AI-OS/actions/runs/48872763791) على `dba88ef`: أربعة تحقق أصلي من المصدر وVSIX وإعادة فتحهما، VS Code 1.105.1. SHA-256 للحزمة المثبتة `46060d3819917a310121756afc279f9fce92cce70b7005a5a51ada9f2092ff4d`.
- تسليم RC1 سجل 107 Node و5 فحوصات Chromium (واجهة اصطناعية) وترقية/تراجع من V0.8/V0.9 ونُسخًا مشفّرة. لا يُحسب Windows/macOS ضمنه.
- [تفعيل V0.9 السابق](docs/V09_NATIVE_TEST_AR.md) لا يثبت نتائج RC2؛ قياس RC2 مستقل ومرتبط بالشجرة والبصمة.
- الاستلام، 2026-12-11: الفحص النوعي و107/107 Node نجحت على مرجع RC1. أُعيد بناء VSIX من أرشيف Git النظيف؛ بصمتها مطابقة لبصمة CI أعلاه. مرجع مصدر RC1 المضغوط SHA-256: `d90e42b1e19e670747e454fd3b0aed5408bca997641dcec561643f92c3e82ed1`.
- [إجراءات التفعيل RC2](docs/RC2_NATIVE_AR.md)، [نتائج سير العمل على GitHub](https://github.com/mmashharawi2021-cell/NEXUS-AI-OS/actions/workflows/v10-rc2-native.yml). يجب أن تطابق النتيجة SHA الحزمة والالتزام المقصودين. سجل نتائج ما بعد البناء يُحفظ خارج الالتزام المختبَر حتى لا يُغيّر بصمته.

## تحديث RC3

[RC2 macOS](https://github.com/mmashharawi2021-cell/NEXUS-AI-OS/actions/runs/48877240497/job/150309308273): بصمة VSIX طابقت Linux لكن التفعيل لم يكتمل، وتجاوز مسار IPC حد طول النظام. [بوابة RC3](https://github.com/mmashharawi2021-cell/NEXUS-AI-OS/actions/workflows/v10-rc3-native.yml) تحصر مسار macOS دون تعديل حماية VS Code.
