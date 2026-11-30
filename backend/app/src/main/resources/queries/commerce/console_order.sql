/*---
id: commerce.console.order
description: One sales order, the summary of its detail page in the described administration
entities: [SalesOrder, Warehouse]
params:
  orderId: { like: SalesOrder.orderId, required: true, description: The order }
results:
  orderId:       { from: SalesOrder.orderId }
  orderNo:       { from: SalesOrder.orderNo }
  customerCode:  { from: SalesOrder.customerCode }
  warehouseCode: { from: Warehouse.warehouseCode }
  status:        { from: SalesOrder.status }
  orderedTime:   { from: SalesOrder.orderedTime }
  shippedTime:   { from: SalesOrder.shippedTime }
  totalAmount:   { from: SalesOrder.totalAmount }
personal: none
permissions: [commerce.order.read]
---*/
SELECT
    o.{{SalesOrder.orderId}}      AS orderId,
    o.{{SalesOrder.orderNo}}      AS orderNo,
    o.{{SalesOrder.customerCode}} AS customerCode,
    w.{{Warehouse.warehouseCode}} AS warehouseCode,
    o.{{SalesOrder.status}}       AS status,
    o.{{SalesOrder.orderedTime}}  AS orderedTime,
    o.{{SalesOrder.shippedTime}}  AS shippedTime,
    o.{{SalesOrder.totalAmount}}  AS totalAmount
FROM {{SalesOrder}} o
JOIN {{Warehouse}} w ON w.{{Warehouse.warehouseId}} = o.{{SalesOrder.warehouseId}}
WHERE o.{{SalesOrder.orderId}} = :orderId
