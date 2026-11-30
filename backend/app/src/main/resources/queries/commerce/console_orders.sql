/*---
id: commerce.console.orders
description: Sales orders for the described administration (docs/design/12-frontend.md section 15), by status
entities: [SalesOrder, Warehouse]
params:
  status: { like: SalesOrder.status, description: Only orders of this status when given }
results:
  orderId:       { from: SalesOrder.orderId }
  orderNo:       { from: SalesOrder.orderNo }
  customerCode:  { from: SalesOrder.customerCode }
  warehouseCode: { from: Warehouse.warehouseCode }
  status:        { from: SalesOrder.status }
  orderedTime:   { from: SalesOrder.orderedTime }
  totalAmount:   { from: SalesOrder.totalAmount }
personal: none
list:
  filters: [orderNo, customerCode, warehouseCode, orderedTime, totalAmount]
  sorts:   [orderNo, orderedTime, totalAmount]
  defaultSort: { field: orderedTime, asc: false }
  key: [orderId]
permissions: [commerce.order.read]
---*/
SELECT
    o.{{SalesOrder.orderId}}      AS orderId,
    o.{{SalesOrder.orderNo}}      AS orderNo,
    o.{{SalesOrder.customerCode}} AS customerCode,
    w.{{Warehouse.warehouseCode}} AS warehouseCode,
    o.{{SalesOrder.status}}       AS status,
    o.{{SalesOrder.orderedTime}}  AS orderedTime,
    o.{{SalesOrder.totalAmount}}  AS totalAmount
FROM {{SalesOrder}} o
JOIN {{Warehouse}} w ON w.{{Warehouse.warehouseId}} = o.{{SalesOrder.warehouseId}}
WHERE (CAST(:status AS text) IS NULL OR o.{{SalesOrder.status}} = :status)
