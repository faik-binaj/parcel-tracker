import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTestIcons } from '../../testing/shipments';
import { TopBar } from './top-bar';

describe('TopBar', () => {
  let fixture: ComponentFixture<TopBar>;
  let el: HTMLElement;
  let events: string[];

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [TopBar],
      providers: [provideRouter([]), provideTestIcons()],
    });
    fixture = TestBed.createComponent(TopBar);
    fixture.componentRef.setInput('shopLabel', 'Shop A');
    events = [];
    const c = fixture.componentInstance;
    c.newShipment.subscribe(() => events.push('newShipment'));
    c.switchShop.subscribe(() => events.push('switchShop'));
    c.logout.subscribe(() => events.push('logout'));
    el = fixture.nativeElement;
    await fixture.whenStable();
  });

  const button = (label: string) =>
    Array.from(el.querySelectorAll('button')).find((b) =>
      b.textContent?.includes(label),
    ) as HTMLButtonElement;

  it('shows which shop is signed in', () => {
    expect(el.querySelector('.who')?.textContent).toContain('Signed in to');
    expect(el.querySelector('.who')?.textContent).toContain('Shop A');
  });

  it('links to the shipment list', () => {
    const link = el.querySelector('nav a') as HTMLAnchorElement;
    expect(link.textContent?.trim()).toBe('Shipments');
    expect(link.getAttribute('href')).toBe('/shipments');
  });

  it('reports each action and does nothing else itself', () => {
    button('New shipment').click();
    button('Switch shop').click();
    button('Log out').click();

    expect(events).toEqual(['newShipment', 'switchShop', 'logout']);
  });
});
