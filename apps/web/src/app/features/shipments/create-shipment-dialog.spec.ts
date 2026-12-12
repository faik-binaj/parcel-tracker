import { TestBed } from '@angular/core/testing';
import { shipment } from '../../testing/shipments';
import { CreateShipmentDialog } from './create-shipment-dialog';

describe('CreateShipmentDialog', () => {
  let dialog: CreateShipmentDialog;

  beforeEach(() => {
    dialog = TestBed.inject(CreateShipmentDialog);
    dialog.reset();
  });

  it('starts closed, with nothing to confirm', () => {
    expect(dialog.isOpen()).toBe(false);
    expect(dialog.created()).toBeNull();
  });

  it('opens and closes', () => {
    dialog.open();
    expect(dialog.isOpen()).toBe(true);

    dialog.close();
    expect(dialog.isOpen()).toBe(false);
  });

  it('confirm closes the form and remembers the new shipment', () => {
    dialog.open();

    dialog.confirm(shipment(1));

    expect(dialog.isOpen()).toBe(false);
    expect(dialog.created()?.tracking_number).toBe('PT-100001');
  });

  it('opening the form again drops the previous confirmation', () => {
    dialog.confirm(shipment(1));

    dialog.open();

    expect(dialog.created()).toBeNull();
  });

  it('the confirmation can be dismissed', () => {
    dialog.confirm(shipment(1));

    dialog.dismissConfirmation();

    expect(dialog.created()).toBeNull();
  });

  it('reset closes the form and forgets the shipment', () => {
    dialog.confirm(shipment(1));
    dialog.open();
    dialog.confirm(shipment(2));

    dialog.reset();

    expect(dialog.isOpen()).toBe(false);
    expect(dialog.created()).toBeNull();
  });
});
