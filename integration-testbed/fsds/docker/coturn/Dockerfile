ARG COTURN_BASE_IMAGE=coturn/coturn:4.6.2
FROM ${COTURN_BASE_IMAGE}
ARG VCS_REF=unknown
ARG BUILD_DATE=unknown
LABEL org.opencontainers.image.revision="${VCS_REF}" \
      org.opencontainers.image.created="${BUILD_DATE}" \
      com.fsds.distributable="true"
COPY config/pixelstreaming/turnserver.conf /etc/coturn/turnserver.conf
CMD ["-c", "/etc/coturn/turnserver.conf"]

