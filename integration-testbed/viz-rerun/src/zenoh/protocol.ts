export type ProtocolContract = {
  auth_token_field: string;
  interfaces: {
    topics: Record<string, string>;
    services: Record<string, string>;
  };
  services: {
    get_parameters: string;
    set_parameters: string;
    describe_parameters: string;
  };
  topics: {
    cones: string;
    carstate: string;
    global_path: string;
  };
  cone_enums: {
    color: Record<string, number>;
    source: Record<string, number>;
  };
  zenoh: {
    topics: Record<string, string>;
    services: Record<string, string>;
    reply_keyexpr_rule: string;
    request_framing: { payload: string; attachment: string };
    reply_framing: { payload: string; attachment: string };
  };
};
