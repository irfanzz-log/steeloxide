/**
 * Payment provider contract. No gateway is integrated yet — this exists so a
 * future provider only implements the interface below.
 */
export class PaymentProvider {
  get id() {
    throw new Error("payment provider must declare an id");
  }
  async createPayment(_order) {
    throw new Error(`${this.id}: createPayment not implemented`);
  }
  async getPaymentStatus(_payment) {
    throw new Error(`${this.id}: getPaymentStatus not implemented`);
  }
  async verifyWebhook(_request) {
    throw new Error(`${this.id}: verifyWebhook not implemented`);
  }
  async refundPayment(_payment) {
    throw new Error(`${this.id}: refundPayment not implemented`);
  }
}

export { PaymentProvider as default };
