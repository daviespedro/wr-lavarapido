import type { Operations } from './operations';
export type VehicleStatus = 'Aguardando' | 'Em lavagem' | 'Finalizado';
export interface Client { phone: string; name: string; model: string; plate: string; visits: number; document?: string; email?: string; address?: string; brand?: string; color?: string; year?: string }
export interface Vehicle { id: string; client: Client; serviceId: string; serviceName?: string; amount: number; status: VehicleStatus; arrivedAt: string; finalizedAt?: string; visitId?: string; loyaltyEligible?: boolean; loyaltyCredits?: number; loyaltyAt?: string; serviceDescription?: string; estimatedMinutes?: number; complimentary?: boolean; quoteId?: string }
export interface Transaction { id: string; date: string; description: string; type: 'entrada' | 'saida'; amount: number; createdAt: string; vehicleId?: string; serviceClient?: Client; payment?: PaymentMethod; paymentParts?: PaymentPart[]; editedAt?: string }
export interface Database { version: 2; clients: Client[]; clientVehicles?: Client[]; removedClientVehicles?: string[]; vehicles: Vehicle[]; transactions: Transaction[]; completed?: CompletedService[]; operations?: Operations }
export interface ReceptionInput { phone: string; name: string; model: string; plate: string; serviceId: string; amount: number; visitId?: string }
export const paymentMethods = ['Dinheiro', 'PIX', 'Crédito', 'Débito'] as const;
export type PaymentMethod = typeof paymentMethods[number];
export interface PaymentPart { method: PaymentMethod; amount: number }
export interface CompletedService extends Vehicle { completedAt: string }
export interface RecurringExpense { id: string | number; descricao: string; valor: number; diaVencimento: number; active?: boolean }
export type RecurringLog = string;

export interface ServiceType { id: string; name: string; suggestedAmount?: number; description?: string; photo?: string; publicVisible?: boolean; category?: string; estimatedMinutes?: number }
