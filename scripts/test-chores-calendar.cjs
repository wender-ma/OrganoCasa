const assert = require('assert');
const path = require('path');
const fs = require('fs');
const esbuild = require('esbuild');

const outDir = '/tmp/organocasa-test-chores';
fs.mkdirSync(outDir, { recursive: true });

esbuild.buildSync({
  entryPoints: [path.resolve(__dirname, '../src/utils/choreCalendar.ts')],
  bundle: true,
  platform: 'node',
  format: 'cjs',
  outfile: path.join(outDir, 'choreCalendar.cjs')
});

const {
  toDateKey,
  getMondayKeyOfDate,
  shiftWeekStartKey,
  getWeekDays,
  buildMonthCalendarWeeks,
  getMemberInitials,
  resolveChoreMembers,
  buildChoreLogId,
  encodeChoreLogParticipants,
  parseChoreLogParticipants,
  isJointChoreLog,
  reorderChoreTasks
} = require(path.join(outDir, 'choreCalendar.cjs'));

console.log('=== TESTES DE CALENDÁRIO E TAREFAS DOMÉSTICAS ===\n');

// 1. Segunda-feira da semana (inclusive quando hoje é domingo)
const sunday = new Date(2026, 11, 6, 12, 0, 0); // 06/12/2026 (Domingo)
assert.strictEqual(toDateKey(sunday), '2026-12-06');
assert.strictEqual(getMondayKeyOfDate(sunday), '2026-11-30');

const monday = new Date(2026, 11, 7, 12, 0, 0); // 07/12/2026 (Segunda)
assert.strictEqual(getMondayKeyOfDate(monday), '2026-12-07');
assert.strictEqual(shiftWeekStartKey('2026-11-30', 1), '2026-12-07');
assert.strictEqual(shiftWeekStartKey('2026-12-07', -1), '2026-11-30');
console.log('✓ Cálculo de segunda-feira (inclusive domingo) e navegação entre semanas OK');

// 2. Dias da semana Seg..Dom
const weekDays = getWeekDays('2026-11-30', sunday);
assert.strictEqual(weekDays.length, 7);
assert.deepStrictEqual(
  weekDays.map((d) => d.shortLabel),
  ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom']
);
assert.strictEqual(weekDays[0].dateKey, '2026-11-30');
assert.strictEqual(weekDays[6].dateKey, '2026-12-06');
assert.strictEqual(weekDays[6].isToday, true);
assert.strictEqual(weekDays[5].isToday, false);
console.log('✓ Dias da semana (Seg..Dom) e destaque do dia atual OK');

// 3. Calendário mensal agrupado em semanas clicáveis (Dezembro 2026: 1º é Terça, 31 é Quinta)
const decWeeks = buildMonthCalendarWeeks(2026, 11, sunday);
assert.strictEqual(decWeeks.length, 5);
assert.strictEqual(decWeeks[0].weekStartKey, '2026-11-30');
assert.strictEqual(decWeeks[0].weekEndKey, '2026-12-06');
assert.strictEqual(decWeeks[0].isCurrentWeek, true);
assert.strictEqual(decWeeks[0].days[0].inCurrentMonth, false); // 30/11
assert.strictEqual(decWeeks[0].days[1].inCurrentMonth, true);  // 01/12
assert.strictEqual(decWeeks[4].weekStartKey, '2026-12-28');
assert.strictEqual(decWeeks[4].weekEndKey, '2027-01-03');
assert.strictEqual(decWeeks[4].days[3].dateKey, '2026-12-31');
assert.strictEqual(decWeeks[4].days[3].inCurrentMonth, true);
assert.strictEqual(decWeeks[4].days[4].inCurrentMonth, false); // 01/01/2027
console.log('✓ Calendário mensal (semanas Seg..Dom com transbordamento de mês) OK');

// 4. Iniciais dos moradores
assert.strictEqual(getMemberInitials('Wender Ma'), 'WM');
assert.strictEqual(getMemberInitials('wender_ma'), 'WM');
assert.strictEqual(getMemberInitials('paulasilva-01'), 'PA');
assert.strictEqual(getMemberInitials('Ana Paula Souza'), 'AP');
assert.strictEqual(getMemberInitials('Álvaro'), 'AL');
assert.strictEqual(getMemberInitials('   '), '??');
console.log('✓ Geração de iniciais (espaços, _, -, acentos) OK');

// 5. Cores distintas automáticas quando dois membros vêm com o padrão #10b981
const resolved = resolveChoreMembers([
  { id: 'm1', name: 'wender_ma', color: '#10b981' },
  { id: 'm2', name: 'paulasilva-01', color: '#10b981' },
  { id: 'm3', name: 'Lucas', color: '#10b981' }
]);
const colorSet = new Set(resolved.map((m) => m.color.toLowerCase()));
assert.strictEqual(colorSet.size, 3, 'Cada morador deve receber uma cor distinta');
assert.strictEqual(resolved[0].initials, 'WM');
assert.strictEqual(resolved[1].initials, 'PA');
assert.strictEqual(resolved[2].initials, 'LU');
console.log('✓ Atribuição de cores distintas para membros com cor padrão duplicada OK');

// 6. ID determinístico por célula (tarefa + data)
assert.strictEqual(buildChoreLogId('chore-1', '2026-12-06'), 'chore-1__2026-12-06');
console.log('✓ ID determinístico por célula (taskId__dateKey) OK');

// 7. Reordenação de tarefas com atualização sequencial de sortOrder
const initialTasks = [
  { id: 't1', name: 'Lavar louça', sortOrder: 0 },
  { id: 't2', name: 'Lavar roupa', sortOrder: 1 },
  { id: 't3', name: 'Limpar a casa', sortOrder: 2 },
  { id: 't4', name: 'Fazer comida', sortOrder: 3 }
];
const movedDown = reorderChoreTasks(initialTasks, 0, 2);
assert.deepStrictEqual(
  movedDown.map((t) => [t.id, t.sortOrder]),
  [
    ['t2', 0],
    ['t3', 1],
    ['t1', 2],
    ['t4', 3]
  ]
);
const movedUp = reorderChoreTasks(movedDown, 3, 0);
assert.deepStrictEqual(
  movedUp.map((t) => [t.id, t.sortOrder]),
  [
    ['t4', 0],
    ['t2', 1],
    ['t3', 2],
    ['t1', 3]
  ]
);
// Limites inválidos preservam referência
assert.strictEqual(reorderChoreTasks(initialTasks, -1, 2), initialTasks);
assert.strictEqual(reorderChoreTasks(initialTasks, 1, 99), initialTasks);
assert.strictEqual(reorderChoreTasks(initialTasks, 2, 2), initialTasks);
console.log('✓ Reordenação de tarefas (subir, descer e proteção de limites) OK');

// 8. Ação conjunta (2 ou mais pessoas) com codificação/decodificação retrocompatível
const soloEncoded = encodeChoreLogParticipants([
  { id: 'm1', name: 'wender_ma', initials: 'WM', color: '#10b981' }
]);
assert.strictEqual(soloEncoded.memberId, 'm1');
assert.strictEqual(isJointChoreLog(soloEncoded), false);
assert.strictEqual(parseChoreLogParticipants(soloEncoded).length, 1);

const jointEncoded = encodeChoreLogParticipants([
  { id: 'm1', name: 'wender_ma', initials: 'WM', color: '#10b981' },
  { id: 'm2', name: 'paulasilva-01', initials: 'PA', color: '#3b82f6' },
  { id: 'm1', name: 'wender_ma', initials: 'WM', color: '#10b981' } // duplicata deve ser ignorada
]);
assert.strictEqual(jointEncoded.memberId, 'm1|m2');
assert.strictEqual(jointEncoded.memberInitials, 'WM+PA');
assert.strictEqual(jointEncoded.memberColor, '#10b981|#3b82f6');
assert.strictEqual(isJointChoreLog(jointEncoded), true);

const liveMap = new Map([
  ['m1', { id: 'm1', name: 'Wender', initials: 'WE', color: '#8b5cf6' }],
  ['m2', { id: 'm2', name: 'Paula', initials: 'PA', color: '#ec4899' }]
]);
const parsedJoint = parseChoreLogParticipants(jointEncoded, liveMap);
assert.strictEqual(parsedJoint.length, 2);
assert.strictEqual(parsedJoint[0].memberColor, '#8b5cf6');
assert.strictEqual(parsedJoint[1].memberColor, '#ec4899');
assert.strictEqual(parsedJoint[0].memberInitials, 'WE');
console.log('✓ Ação conjunta (encode, parse, deduplicação e atualização dinâmica de cores) OK');

console.log('\n🎉 Todos os testes de tarefas domésticas passaram com sucesso!');
