# Реализация: соответствие кода и требований

## Файлы, которые были изменены

| Файл | Что сделано |
|------|-----------|
| `server/pricing.engine.ts` | Полная реализация `PricingEngine.calculate()` |
| `src/components/ResultsPanel.tsx` | Структурированный UI вместо сырого JSON |

---

## 1. Порядок проверки правил (приоритет)

**Требование из README:**
> Правила проверяются в порядке из `rules.seed.ts` — этот порядок и есть приоритет.

**Код** (`pricing.engine.ts`):
```typescript
const allRules = this.rulesService.findAll(); // возвращает SEED_RULES как есть
const participatingRules = allRules.filter((rule) => { ... });
for (const rule of participatingRules) { ... }
```

`RulesService.findAll()` возвращает массив в том порядке, в котором правила заданы в `rules.seed.ts`. Цикл `for...of` идёт по порядку — значит первое правило в списке имеет наивысший приоритет.

---

## 2. Конфликт правил: кто побеждает

**Требование:**
> Если два правила конфликтуют, выигрывает то, что стоит раньше в списке, а второе идёт в исключённые с пометкой о конфликте.

**Код** (`pricing.engine.ts`, метод `evaluateRule`):
```typescript
// 3. Conflict check — if any already-applied rule is in this rule's excludes
for (const applied of appliedRules) {
  if (rule.excludes.includes(applied.code)) {
    return {
      status: 'excluded',
      result: {
        code: rule.code,
        reason: 'conflict',
        detail: `conflicts with applied rule ${applied.code}`,
      },
    };
  }
}
```

Когда проверяется правило B, мы смотрим: есть ли уже применённое правило A в списке `B.excludes`? Если да — B исключается, A остаётся. Побеждает тот, кто был применён раньше (стоит выше в seed-массиве).

**Пример из seed:**
- `SUMMER20` (позиция 2) имеет `excludes: ['BOGO_SHOES']`
- `BOGO_SHOES` (позиция 3) имеет `excludes: ['SUMMER20']`
- Если оба введены — SUMMER20 применяется первой, BOGO_SHOES исключается с конфликтом.

---

## 3. Участие правила в расчёте

**Требование:**
> Правило может либо применяться само по себе, либо требовать промокод от покупателя.

**Код** (`pricing.engine.ts`):
```typescript
const participatingRules = allRules.filter((rule) => {
  if (!rule.requiresCode) return true;  // авто-применение
  return couponSet.has(rule.code.toUpperCase()); // только если введён
});
```

- `requiresCode: false` → всегда участвует (VIP10)
- `requiresCode: true` → участвует только если покупатель ввёл этот код

---

## 4. Что попадает в ответ, а что нет

**Требование:**
> То, что реально участвовало в расчёте, но не подошло, должно попасть в ответ с причиной. А код, который покупатель вообще не вводил и который не применяется автоматически — в ответе просто не фигурирует.

**Код:**
- Участники расчёта → попадают в `appliedRules` или `excludedRules`
- Коды, которые покупатель не ввёл и которые не авто-применяются → фильтруются на этапе `participatingRules`

---

## 5. Каждая скидка считается от исходной цены

**Требование:**
> Каждое применённое правило считается от исходной цены строки, а не от уже сниженной другим правилом суммой.

**Код** (`pricing.engine.ts`, метод `calculateDiscount`):
```typescript
private calculateDiscount(rule, lines, subtotalCents): number {
  switch (rule.type) {
    case 'PERCENT_CATEGORY':
      return this.calcPercentCategory(rule, lines);
    // ...
  }
}
```

Каждый вызов `calculateDiscount` получает оригинальный массив `lines` с неизменёнными `lineSubtotalCents`. Правила не модифицируют строки корзины — они только читают.

---

## 6. Расчёт_PERCENT_CATEGORY

**Требование из README:**
> У процентной скидки на категорию это довольно прямолинейно.

**Код:**
```typescript
private calcPercentCategory(rule, lines): number {
  const eligible = lines.filter((l) => l.category === rule.category);
  return eligible.reduce((sum, l) =>
    sum + Math.round(l.lineSubtotalCents * rule.percent / 100), 0);
}
```

Фильтруем строки по категории → считаем процент от каждой строки → округляем → суммируем.

---

## 7. Расчёт FIXED_ORDER

**Требование:**
> У фиксированной скидки на заказ это довольно прямолинейно.

**Код:**
```typescript
private calcFixedOrder(rule, subtotalCents): number {
  return subtotalCents >= rule.minSubtotalCents ? rule.amountCents : 0;
}
```

Проверяем порог → выдаём фиксированную сумму или 0.

---

## 8. Расчёт BOGO ("купи X — получи Y")

**Требование:**
> Нужно собрать все подходящие товары в один пул, отсортировать по цене и отдавать скидку на самые дешёвые — "бесплатный подарок" — это всегда самая дешёвая позиция.

**Код** (`pricing.engine.ts`, метод `calcBogo`):
```typescript
private calcBogo(rule, lines): number {
  // 1. Собираем пул подходящих товаров
  const pool: { unitPriceCents: number; qty: number }[] = [];
  for (const line of lines) {
    const matches = 'sku' in rule.scope
      ? line.sku === rule.scope.sku
      : line.category === rule.scope.category;
    if (matches) {
      pool.push({ unitPriceCents: line.unitPriceCents, qty: line.qty });
    }
  }

  // 2. Сортируем по цене (самые дешёвые первые)
  pool.sort((a, b) => a.unitPriceCents - b.unitPriceCents);

  // 3. Считаем группы
  const totalEligible = pool.reduce((sum, p) => sum + p.qty, 0);
  const groupSize = rule.buyQty + rule.getQty;
  if (totalEligible < groupSize) return 0;

  const numGroups = Math.floor(totalEligible / groupSize);
  let freeItemsNeeded = numGroups * rule.getQty;

  // 4. Идём с самого дешёвого конца
  let discountCents = 0;
  for (const item of pool) {
    if (freeItemsNeeded <= 0) break;
    const take = Math.min(item.qty, freeItemsNeeded);
    discountCents += Math.round(take * item.unitPriceCents * rule.discountPercent / 100);
    freeItemsNeeded -= take;
  }
  return discountCents;
}
```

Пошагово:
1. Собираем все товары нужной категории/SKU в один массив
2. Сортируем по цене по возрастанию
3. Считаем, сколько полных групп влезает
4. Бесплатных товаров = группы × getQty
5. Идём с самого дешёвого конца и выдаём скидку

---

## 9. Бесплатная доставка — не уменьшает сумму

**Требование:**
> Бесплатная доставка отдельно: она не уменьшает сумму в деньгах, а просто выставляет флаг в ответе.

**Код** (`pricing.engine.ts`):
```typescript
// В calculate():
const shippingWaived = appliedRules.some((r) => r.type === 'FREE_SHIPPING');

// В evaluateRule():
if (rule.type === 'FREE_SHIPPING') {
  return {
    status: 'applied',
    result: {
      code: rule.code,
      type: rule.type,
      discountCents: 0,  // <-- 0 копеек скидки
      description: this.describeRule(rule),
    },
  };
}
```

FREE_SHIPPING применяется с `discountCents: 0`, но ставит флаг `shippingWaived: true`.

---

## 10. FREE_SHIPPING неconsumes слот стэкинга

**Требование:**
> Лимит на количество одновременных скидок — этот лимит настроен в policy.config.ts.

**Код** (`pricing.engine.ts`):
```typescript
// 4. Stacking cap — only counts monetary discounts, not FREE_SHIPPING
if (rule.type !== 'FREE_SHIPPING') {
  const monetaryDiscounts = appliedRules.filter((r) => r.type !== 'FREE_SHIPPING').length;
  if (monetaryDiscounts >= MAX_STACKABLE_DISCOUNTS) {
    return { status: 'excluded', result: { ... reason: 'cap_reached' } };
  }
}
```

Бесплатная доставка считается отдельно — она не занимает один из 2 слотов.

---

## 11. Просроченные и исчерпанные купоны

**Требование:**
> Есть отдельная причина для "лимит использований купона исчерпан"? Нет, это заворачивается в ту же причину, что и обычный истёкший срок действия.

**Код** (`pricing.engine.ts`):
```typescript
// 1. Expiration check
if (rule.expiresAt && new Date(rule.expiresAt) < new Date()) {
  return { status: 'excluded', result: { reason: 'expired', ... } };
}

// 2. Usage limit check
if (rule.requiresCode) {
  const usage = this.rulesService.getCouponUsage(rule.code);
  if (usage && usage.usageCount >= usage.usageLimit) {
    return { status: 'excluded', result: { reason: 'expired', ... } };
  }
}
```

Оба случая возвращают одну и ту же причину `expired`.

---

## 12. Налог считается последним

**Требование:**
> Налог считается в самом конце, и именно на сумму после скидок — TaxService для этого уже дан, вызвать его нужно один раз.

**Код** (`pricing.engine.ts`):
```typescript
const discountTotalCents = appliedRules.reduce((sum, r) => sum + r.discountCents, 0);
const discountedSubtotalCents = subtotalCents - discountTotalCents;
const taxCents = this.taxService.calculateTax(discountedSubtotalCents, request.region);
const totalCents = discountedSubtotalCents + taxCents;
```

Порядок: скидки → tax → итог. TaxService вызывается один раз.

---

## 13. Поля description и detail

**Требование:**
> Поля `description` у применённых правил и `detail` у исключённых — обычный текст. Достаточно короткого понятного объяснения.

**Код** (`pricing.engine.ts`, методы `describeRule` и `describeNoMatch`):
```typescript
private describeRule(rule): string {
  switch (rule.type) {
    case 'PERCENT_CATEGORY': return `${rule.percent}% off ${rule.category}`;
    case 'FIXED_ORDER': return `$${...} off orders over $${...}`;
    case 'BOGO': return `Buy ${rule.buyQty} get ${rule.getQty} free on ${rule.discountPercent}% discount`;
    case 'FREE_SHIPPING': return `Free shipping on orders over $${...}`;
  }
}

private describeNoMatch(rule): string {
  switch (rule.type) {
    case 'PERCENT_CATEGORY': return `no items in cart belong to category "${rule.category}"`;
    case 'FIXED_ORDER': return `cart subtotal is below the minimum of $${...}`;
    case 'BOGO': return `insufficient eligible items (${scope}) for buy-${...}-get-${...}`;
    case 'FREE_SHIPPING': return `cart subtotal is below the minimum of $${...}`;
  }
}
```

---

## 14. Фронтенд: ResultsPanel

**Требование:**
> ResultsPanel должен показать состав корзины по строкам, какие правила применились и с какой скидкой, какие не подошли и почему, а также итоговую раскладку: сумма → скидка → сумма после скидки → налог → итог, плюс отметку о бесплатной доставке.

**Код** (`src/components/ResultsPanel.tsx`):

| Секция UI | Что показывает |
|-----------|---------------|
| **Cart Items** | Таблица: SKU, Category, Qty, Unit Price, Subtotal |
| **Applied Discounts** | Зелёные чекбоксы: код, описание, сумма скидки |
| **Excluded Rules** | Крестики: код, бейдж причины, пояснение |
| **Summary** | Subtotal → Discount → After discount → Tax → Total |
| **Free shipping** | "Free shipping applied" если `shippingWaived: true` |
