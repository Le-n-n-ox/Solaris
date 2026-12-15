declare module "@paystack/inline-js" {
  export interface PaystackSuccess {
    id: number;
    reference: string;
    message: string;
  }
  export interface PaystackCallbacks {
    onSuccess?: (t: PaystackSuccess) => void;
    onCancel?: () => void;
    onLoad?: (t: { id: number; accessCode: string }) => void;
    onError?: (e: { message: string }) => void;
  }
  export default class PaystackPop {
    resumeTransaction(accessCode: string, callbacks?: PaystackCallbacks): unknown;
  }
}
