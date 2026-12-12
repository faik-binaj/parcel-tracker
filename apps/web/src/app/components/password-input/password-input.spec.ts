import { ComponentFixture, TestBed } from '@angular/core/testing';
import { importProvidersFrom } from '@angular/core';
import { Eye, EyeOff, LucideAngularModule } from 'lucide-angular';
import { PasswordInput } from './password-input';

describe('PasswordInput', () => {
  let fixture: ComponentFixture<PasswordInput>;
  let input: HTMLInputElement;
  let toggle: HTMLButtonElement;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [PasswordInput],
      providers: [
        importProvidersFrom(LucideAngularModule.pick({ Eye, EyeOff })),
      ],
    });
    fixture = TestBed.createComponent(PasswordInput);
    await fixture.whenStable();
    input = fixture.nativeElement.querySelector('input');
    toggle = fixture.nativeElement.querySelector('button');
  });

  it('hides the value by default', () => {
    expect(input.type).toBe('password');
    expect(toggle.getAttribute('aria-label')).toBe('Show value');
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
  });

  it('the toggle reveals and re-hides the value', async () => {
    toggle.click();
    await fixture.whenStable();

    expect(input.type).toBe('text');
    expect(toggle.getAttribute('aria-label')).toBe('Hide value');
    expect(toggle.getAttribute('aria-pressed')).toBe('true');

    toggle.click();
    await fixture.whenStable();

    expect(input.type).toBe('password');
  });

  // A submit-type toggle inside the login form would sign the user in on every click.
  it('the toggle does not submit a surrounding form', () => {
    expect(toggle.type).toBe('button');
  });

  it('typing updates the bound value', () => {
    input.value = 'key_shop_a_dev';
    input.dispatchEvent(new Event('input'));

    expect(fixture.componentInstance.value()).toBe('key_shop_a_dev');
  });

  it('applies inputs: id, placeholder, value and the invalid state', async () => {
    fixture.componentRef.setInput('inputId', 'apiKey');
    fixture.componentRef.setInput('placeholder', 'Paste your API key');
    fixture.componentRef.setInput('value', 'abc');
    fixture.componentRef.setInput('invalid', true);
    await fixture.whenStable();

    expect(input.id).toBe('apiKey');
    expect(input.placeholder).toBe('Paste your API key');
    expect(input.value).toBe('abc');
    expect(
      fixture.nativeElement
        .querySelector('.pw')
        .classList.contains('pw--invalid'),
    ).toBe(true);
  });
});
