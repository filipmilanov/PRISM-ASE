export type ProtocolContract = {
  rosDomainId: number
  zenoh: {
    topics: Record<string, string>
    services: Record<string, string>
  }
  interfaces: {
    topics: Record<string, TopicEndpointMeta>
    services: Record<string, ServiceEndpointMeta>
  }
}

export type TopicEndpointMeta = {
  rosType: string
  schemaName: string
  ddsTypeName: string
  typeHash: string
  zenohKeyExpr: string
}

export type ServiceEndpointMeta = {
  rosType: string
  ddsTypeName: string
  typeHash: string
  zenohKeyExpr: string
}
