import {test,expect} from '@playwright/test';
test('Главная, каталог, карточка кейса, вход и адаптивность',async({page})=>{
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');await expect(page.getByRole('heading',{name:/ТВОЯ БАЗА/})).toBeVisible();
 await page.getByRole('button',{name:'Каталог кейсов'}).click();
 await expect(page.getByRole('heading',{name:'Оружейные кейсы'})).toBeVisible();
 await page.getByRole('button',{name:/Тестовый кейс/}).click();
 await expect(page.getByRole('dialog')).toBeVisible();await expect(page.getByText('50.0000%').first()).toBeVisible();
 await page.getByRole('button',{name:'Закрыть'}).click();
 await page.getByRole('button',{name:'Войти',exact:true}).click();
 await page.getByRole('button',{name:'Регистрация',exact:true}).click();
 await page.getByLabel('Логин').fill('browser-tester');await page.getByLabel('Пароль').fill('browser-password-123');
 await page.getByRole('button',{name:'Создать аккаунт'}).click();
 await expect(page.getByText('Тестовый баланс',{exact:true})).toBeVisible();await expect(page.getByText('0,00 ₽',{exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Каталог',exact:true}).click();await expect(page.getByRole('heading',{name:'Предметы CS2'})).toBeVisible();await expect(page.getByText('Тест a',{exact:true})).toBeVisible();
 await page.setViewportSize({width:390,height:844});await expect(page.getByRole('heading',{name:'Предметы CS2'})).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBeTruthy();
 expect(errors).toEqual([]);
});
