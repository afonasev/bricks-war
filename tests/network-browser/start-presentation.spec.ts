import {mkdir} from 'node:fs/promises';
import {expect,test} from '@playwright/test';

test('creator Start uses the approved lower action row separate from own-card readiness',async({page,browser,baseURL})=>{
  const room=`Start layout ${Date.now()}`;
  await page.addInitScript(()=>localStorage.setItem('bricks-war:language:v1','ru'));
  await page.goto('/?muted=1');
  await page.getByRole('button',{name:/^Сетевая игра/}).click();
  await page.getByRole('button',{name:'Создать лобби',exact:true}).click();
  await page.getByLabel('Название лобби').fill(room);
  await page.getByLabel('Ваше имя',{exact:true}).fill('Проверка кнопки');
  await page.getByRole('button',{name:'Создать',exact:true}).click();
  const start=page.getByRole('button',{name:'Начать',exact:true});
  await expect(start).toBeDisabled();

  const guestContext=await browser.newContext({baseURL,locale:'ru-RU'});
  try {
    const guest=await guestContext.newPage();
    await guest.goto('/?muted=1');
    await guest.getByRole('button',{name:/^Сетевая игра/}).click();
    await guest.locator('.network-lobby').filter({hasText:room}).getByRole('button',{name:'Войти',exact:true}).click();
    await guest.getByLabel('Ваше имя',{exact:true}).fill('Проверка гостя');
    await guest.getByRole('button',{name:'Войти',exact:true}).click();
    for(const player of [guest,page])await player.locator('[data-net-action="ready"]').click();
    await expect(start).toBeEnabled();

    const output=process.env.BRICKS_NETWORK_START_EVIDENCE_DIR??test.info().outputDir;
    await mkdir(output,{recursive:true});
    const leave=page.locator('.network-lobby-footer [data-net-action="leave"]');
    for(const viewport of [{width:1440,height:960},{width:1280,height:480},{width:390,height:844}]){
      await page.setViewportSize(viewport);
      await expect(start).toBeInViewport({ratio:1});
      await expect(leave).toBeInViewport({ratio:1});
      await start.focus();
      await expect(start).toBeFocused();
      const layout=await start.evaluate(el=>{
        const r=el.getBoundingClientRect();
        const footer=el.closest('.network-lobby-footer')!;
        const row=footer.getBoundingClientRect();
        const exit=footer.querySelector('[data-net-action="leave"]')!.getBoundingClientRect();
        const reason=footer.querySelector('.network-start-reason')!.getBoundingClientRect();
        const intersects=(other:DOMRect)=>Math.min(r.right,other.right)-Math.max(r.left,other.left)>1
          &&Math.min(r.bottom,other.bottom)-Math.max(r.top,other.top)>1;
        return {
          width:r.width,height:r.height,actionGap:r.left-exit.right,
          verticalCenterOffset:Math.abs(r.top+r.height/2-exit.top-exit.height/2),
          rightInset:Math.abs(r.right-row.right),leftInset:Math.abs(exit.left-row.left),
          clipped:el.scrollWidth>el.clientWidth+1||el.scrollHeight>el.clientHeight+1,
          overlaps:intersects(exit)||intersects(reason),
        };
      });
      await expect(page.locator('[data-own="true"] [data-net-action="ready"]')).toHaveCount(1);
      await expect(page.locator('.network-lobby-footer [data-net-action="ready"]')).toHaveCount(0);
      // The approved desktop and phone layouts use different widths and keep the two actions on one row.
      expect(layout.width).toBeGreaterThanOrEqual(viewport.width===390?114:220);
      expect(layout.height).toBeGreaterThanOrEqual(48);
      expect(layout.actionGap).toBeGreaterThanOrEqual(6);
      expect(layout.verticalCenterOffset).toBeLessThanOrEqual(1);
      expect(layout.rightInset).toBeLessThanOrEqual(1);
      expect(layout.leftInset).toBeLessThanOrEqual(1);
      expect(layout).toMatchObject({clipped:false,overlaps:false});
      await page.screenshot({path:`${output}/start-${viewport.width}x${viewport.height}.png`});
    }
  } finally {await guestContext.close();}
});
