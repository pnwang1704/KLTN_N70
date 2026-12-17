import { Controller, Post, Body, Patch, Put, Delete, Param, Get, Query } from '@nestjs/common';
import { EventPattern, MessagePattern, Payload } from '@nestjs/microservices';
import { OrderService } from './order.service';
import { CreateOrderDto } from './dto/create-order.dto';
import { UpdateItemStatusDto } from './dto/update-item-status.dto';
import { ProcessPaymentDto } from './dto/process-payment.dto';
import { CreateExpenseDto } from './dto/create-expense.dto';

@Controller('orders')
export class OrderController {
  constructor(private readonly orderService: OrderService) {}

  // HTTP endpoint for getting active orders of a table
  @Get('active')
  async getActiveOrdersHttp(
    @Query('branchId') branchId: string,
    @Query('tableId') tableId?: string,
  ) {
    return this.orderService.getActiveOrders({ branchId: branchId || '1', tableId });
  }

  // HTTP endpoint for getting QR orders waiting for cashier confirmation
  @Get('qr-pending')
  async getPendingQrOrdersHttp(@Query('branchId') branchId: string) {
    return this.orderService.getPendingQrOrders(branchId || '1');
  }

  // HTTP endpoint for cashier confirming a QR order
  @Post(':id/confirm-qr')
  async confirmQrOrderHttp(
    @Param('id') id: string,
    @Body() body?: { cashierId?: string },
  ) {
    return this.orderService.confirmQrOrder(id, body?.cashierId);
  }

  // HTTP endpoint for cashier rejecting a QR order
  @Post(':id/reject-qr')
  async rejectQrOrderHttp(
    @Param('id') id: string,
    @Body() body?: { cashierId?: string; reason?: string },
  ) {
    return this.orderService.rejectQrOrder(id, body);
  }

  // HTTP endpoint for processing payment for all table orders
  @Post('pay-table')
  async processTablePaymentHttp(
    @Body() body: {
      branchId: string;
      tableId: string;
      orderIds?: string[];
      paymentMethod: any;
      amountPaid: number;
    },
  ) {
    return this.orderService.processTablePayment(body);
  }

  // HTTP endpoint for creating order (e.g., from POS)
  @Post()
  async createOrderHttp(@Body() createOrderDto: CreateOrderDto) {
    return this.orderService.createOrder(createOrderDto);
  }

  // HTTP endpoint for updating order items / table / note (PUT /orders/:id/items or PATCH /orders/:id)
  @Put(':id/items')
  async updateOrderItemsHttp(@Param('id') id: string, @Body() body: any) {
    return this.orderService.updateOrderItems(id, body);
  }

  @Patch(':id/items')
  async patchOrderItemsHttp(@Param('id') id: string, @Body() body: any) {
    return this.orderService.updateOrderItems(id, body);
  }

  // HTTP endpoint for cancelling unpaid order
  @Patch(':id/cancel')
  async cancelUnpaidOrderHttp(
    @Param('id') id: string,
    @Body() body: { cancelReason: string; cancelledBy?: string },
  ) {
    return this.orderService.cancelUnpaidOrder(id, body);
  }

  // HTTP endpoint for voiding paid order (requires managerPin)
  @Patch(':id/void')
  async voidPaidOrderHttp(
    @Param('id') id: string,
    @Body() body: { cancelReason: string; cancelledBy?: string; managerPin: string },
  ) {
    return this.orderService.voidPaidOrder(id, body);
  }

  // HTTP endpoint for changing payment method of paid order
  @Patch(':id/payment-method')
  async updateOrderPaymentMethodHttp(
    @Param('id') id: string,
    @Body() body: { paymentMethod: string; updatedBy?: string },
  ) {
    return this.orderService.updateOrderPaymentMethod(id, body);
  }

  // HTTP endpoint for deleting pending order
  @Delete(':id')
  async deleteOrderHttp(@Param('id') id: string) {
    return this.orderService.deleteOrder(id);
  }

  // HTTP endpoint for updating item status (e.g., from KDS)
  @Patch('item-status')
  async updateItemStatusHttp(@Body() updateItemStatusDto: UpdateItemStatusDto) {
    return this.orderService.updateItemStatus(updateItemStatusDto);
  }

  // HTTP endpoint for updating order (generic PATCH /orders/:id)
  @Patch(':id')
  async updateOrderHttp(@Param('id') id: string, @Body() body: any) {
    return this.orderService.updateOrderItems(id, body);
  }

  // HTTP endpoint for processing payment
  @Post(':id/pay')
  async processPaymentHttp(
    @Param('id') id: string,
    @Body() processPaymentDto: ProcessPaymentDto,
  ) {
    return this.orderService.processPayment(id, processPaymentDto);
  }

  // Message Pattern for creating order (e.g., from API Gateway)
  @MessagePattern('create_order')
  async handleCreateOrder(@Payload() createOrderDto: CreateOrderDto) {
    return this.orderService.createOrder(createOrderDto);
  }

  // Message Pattern for deleting order (e.g., from API Gateway)
  @MessagePattern('delete_order')
  async handleDeleteOrder(@Payload() id: string) {
    return this.orderService.deleteOrder(id);
  }

  // Message Pattern for updating item status
  @MessagePattern('update_item_status')
  async handleUpdateItemStatus(@Payload() updateItemStatusDto: UpdateItemStatusDto) {
    return this.orderService.updateItemStatus(updateItemStatusDto);
  }

  // Message Pattern for processing payment
  @MessagePattern('process_payment')
  async handleProcessPayment(@Payload() payload: { orderId: string; processPaymentDto: ProcessPaymentDto }) {
    return this.orderService.processPayment(payload.orderId, payload.processPaymentDto);
  }

  // Message Pattern for processing payos webhook
  @MessagePattern('process_payos_webhook')
  async handleProcessPayOSWebhook(@Payload() payload: { orderCode: number; amount: number }) {
    return this.orderService.processPaymentByOrderCode(payload.orderCode, payload.amount);
  }

  // Message Pattern for getting orders
  @MessagePattern('get_orders')
  async handleGetOrders(
    @Payload()
    payload:
      | string
      | {
          branchId: string;
          fromDate?: string;
          toDate?: string;
          status?: string;
          tableId?: string;
          paymentMethod?: string;
        },
  ) {
    return this.orderService.getOrders(payload);
  }

  // HTTP endpoint for getting orders
  @Get()
  async getOrdersHttp(
    @Query('branchId') branchId: string,
    @Query('fromDate') fromDate?: string,
    @Query('toDate') toDate?: string,
    @Query('status') status?: string,
    @Query('tableId') tableId?: string,
    @Query('paymentMethod') paymentMethod?: string,
  ) {
    return this.orderService.getOrders({
      branchId: branchId || '1',
      fromDate,
      toDate,
      status,
      tableId,
      paymentMethod,
    });
  }

  // Message Pattern for updating order items / table / note
  @MessagePattern('update_order_items')
  async handleUpdateOrderItems(@Payload() payload: { orderId: string; data: any }) {
    return this.orderService.updateOrderItems(payload.orderId, payload.data);
  }

  // Message Pattern for cancelling unpaid order
  @MessagePattern('cancel_unpaid_order')
  async handleCancelUnpaidOrder(
    @Payload() payload: { orderId: string; cancelReason: string; cancelledBy?: string },
  ) {
    return this.orderService.cancelUnpaidOrder(payload.orderId, payload);
  }

  // Message Pattern for voiding paid order
  @MessagePattern('void_paid_order')
  async handleVoidPaidOrder(
    @Payload()
    payload: {
      orderId: string;
      cancelReason: string;
      cancelledBy?: string;
      managerPin: string;
    },
  ) {
    return this.orderService.voidPaidOrder(payload.orderId, payload);
  }

  // Message Pattern for updating payment method of paid order
  @MessagePattern('update_order_payment_method')
  async handleUpdateOrderPaymentMethod(
    @Payload() payload: { orderId: string; paymentMethod: string; updatedBy?: string },
  ) {
    return this.orderService.updateOrderPaymentMethod(payload.orderId, payload);
  }

  // Message Pattern for getting active orders of table
  @MessagePattern('get_active_orders')
  async handleGetActiveOrders(@Payload() payload: { branchId: string; tableId?: string }) {
    return this.orderService.getActiveOrders(payload);
  }

  // Message Pattern for getting pending QR orders
  @MessagePattern('get_pending_qr_orders')
  async handleGetPendingQrOrders(@Payload() payload: { branchId: string }) {
    return this.orderService.getPendingQrOrders(payload?.branchId || '1');
  }

  // Message Pattern for confirming QR order
  @MessagePattern('confirm_qr_order')
  async handleConfirmQrOrder(@Payload() payload: { orderId: string; cashierId?: string }) {
    return this.orderService.confirmQrOrder(payload.orderId, payload.cashierId);
  }

  // Message Pattern for rejecting QR order
  @MessagePattern('reject_qr_order')
  async handleRejectQrOrder(
    @Payload() payload: { orderId: string; cashierId?: string; reason?: string },
  ) {
    return this.orderService.rejectQrOrder(payload.orderId, payload);
  }

  // Message Pattern for paying table orders
  @MessagePattern('pay_table_orders')
  async handlePayTableOrders(@Payload() payload: {
    branchId: string;
    tableId: string;
    orderIds?: string[];
    paymentMethod: any;
    amountPaid: number;
  }) {
    return this.orderService.processTablePayment(payload);
  }

  // Message Pattern for getting shift summary
  @MessagePattern('get_shift_summary')
  async handleGetShiftSummary(@Payload() payload: {
    branchId: string;
    cashierId?: string;
    fromDate?: string;
    toDate?: string;
  }) {
    return this.orderService.getShiftSummary(payload);
  }

  // HTTP endpoint for getting shift summary
  @Get('shift-summary')
  async getShiftSummaryHttp(
    @Query('branchId') branchId: string,
    @Query('cashierId') cashierId?: string,
    @Query('fromDate') fromDate?: string,
    @Query('toDate') toDate?: string,
  ) {
    return this.orderService.getShiftSummary({
      branchId: branchId || '1',
      cashierId,
      fromDate,
      toDate,
    });
  }

  // Message Pattern for creating expense
  @MessagePattern('create_expense')
  async handleCreateExpense(@Payload() createExpenseDto: CreateExpenseDto) {
    return this.orderService.createExpense(createExpenseDto);
  }

  // HTTP endpoint for creating expense
  @Post('expenses')
  async createExpenseHttp(@Body() createExpenseDto: CreateExpenseDto) {
    return this.orderService.createExpense(createExpenseDto);
  }

  // RabbitMQ Event Consumer: Tạo phiếu chi INVENTORY_PURCHASE (Idempotent theo po-receipt-<receiptId>)
  @EventPattern('inventory.po_received')
  async handleInventoryPoReceived(@Payload() payload: any) {
    try {
      await this.orderService.handlePoReceivedExpense(payload);
    } catch (e) {
      // Tránh unhandled exception làm crash consumer
    }
  }

  // Message Pattern for getting expenses
  @MessagePattern('get_expenses')
  async handleGetExpenses(@Payload() payload: { branchId?: string; cashierId?: string; fromDate?: string; toDate?: string }) {
    return this.orderService.getExpenses(payload || {});
  }

  // HTTP endpoint for getting expenses
  @Get('expenses')
  async getExpensesHttp(
    @Query('branchId') branchId: string,
    @Query('cashierId') cashierId?: string,
    @Query('fromDate') fromDate?: string,
    @Query('toDate') toDate?: string,
  ) {
    return this.orderService.getExpenses({ branchId: branchId || '1', cashierId, fromDate, toDate });
  }
}

