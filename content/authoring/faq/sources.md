# Вопросы и ответы

Раздел: http://127.0.0.1:18080/#faq

Читатели: пользователи ВентГРАФа, проверяющие схему и результаты расчёта.

## Подтверждения поведения

Пути ниже приведены относительно D:/Work/VENTPRO/.

| Статья | Источники и проверенные сведения |
| --- | --- |
| faq-disconnected | frontend-dev/src/features/editor/connectivityModel.ts, branchNodes.ts, connectivity.ts; features/properties/ConnectionsSection.tsx. Различие внешнего соединения и внутренней точки, список соседних ветвей |
| faq-import-check | frontend-dev/src/features/results/DiagnosticsTab.tsx, diagPrep.ts, strings.ts. Статичный отчёт импорта и текущие списки диагностики |
| faq-merge-properties | frontend-dev/src/features/editor/mergeBranches.ts, geometry.ts. Свойства первой ветви, запрет объединения через занятый узел и ветви с вентилятором, дополнительные ограничения инструмента «Слить» |
| faq-resistance-source | backend-dev/ventgraph/core/scene/compile.py, _working_resistance и compile_scene; frontend-dev/src/features/properties/WorkingAeroSection.tsx, workingDerived.ts. Ручное сопротивление вместо геометрии, отдельная калибровка и сопротивления оборудования |
| faq-no-convergence | backend-dev/ventgraph/core/scene/solve.py; frontend-dev/src/features/results/ResultsTable.tsx, charts/ChartsTab.tsx и ConvergenceChart.tsx. Числа при отсутствии сходимости и график невязки |
| faq-survey-mismatch | frontend-dev/src/features/properties/WorkingAeroSection.tsx; features/surveys/strings.ts, CalibrationWizard.tsx. Ввод замеров, активная съёмка, сверка и калибровка |
| faq-fan-operating-point | frontend-dev/src/features/results/charts/ChartsTab.tsx, FanOperatingChart.tsx; features/components2d/fanCatalog.ts; features/properties/strings.ts. Выбор режима, выключенный вентилятор и допустимая область на графике |
| faq-extra-fan | backend-dev/ventgraph/core/scene/solve.py, core/recirculation/contours.py; frontend-dev/src/features/results/ResultsTable.tsx. Сравнение распределения расходов до и после изменения вентилятора |
| faq-vmp-deadend | backend-dev/ventgraph/core/scene/compile.py, dead_end.py; frontend-dev/src/features/properties/WorkingProperties.tsx. Потребность тупика на магистральной ветви, длина трубы и приоритет собственного трубопровода ВМП |
| faq-regulator-target | frontend-dev/src/features/analysis/OptimizationWizard.tsx, strings.ts, prep.ts; backend-dev/ventgraph/core/regulation/negative.py. Выбор потребностей и кандидатов, добавочное сопротивление, применение окон и повторный расчёт |
| faq-required-flow | backend-dev/ventgraph/core/scene/dead_end.py, compile.py, solve.py; frontend-dev/src/features/properties/WorkingAeroSection.tsx. Различие потребного и расчётного расхода |

## Исследование тем

Материалы конкурентов использованы для выбора вопросов. Ответы о ВентГРАФе написаны по собственным исходникам, без переноса названий команд конкурентов.

- https://ventsim.com/tutorials/
- https://ventsim.invisionzone.com/forum/9-open-discussion-ventilation/
- https://download.aeroset.net/manuals/Basics.pdf
- https://download.aeroset.net/manuals/VentilationAndHeat.pdf
- https://download.aeroset.net/tutorials/VentilationSimulation.pdf
- https://dxi97tvbmhbca.cloudfront.net/upload/user/image/VNet_UserManualAndTutorial20191029205928336.pdf

## Медиа и порядок

Повторно использованы девять опубликованных снимков и восемь роликов. Подписи обозначают операции на записи. Новые записи сложных неисправностей не создавались. Калибровка и подбор окон описаны по исходникам, отдельного видео этих операций в FAQ нет.

Видео в 31 инструкции «Построения схемы» перенесены перед шагами средствами существующего массива blocks. Состав и содержимое 99 шагов, идентификаторы, подписи и файлы медиа сохранены. Изменения оформления и программного кода справки не потребовались.

Исходник раздела: faq.draft.json. Предыдущий комплект сохранён в baseline.json и штатной истории. Проверки сохранности: preservation.json. Новое использование медиа: media-uses.json и общий реестр.
