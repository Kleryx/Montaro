# GraphHopper pentru rutare. Configurarea e în config.yml; datele se construiesc cu
# `montaro-pipelines routing build`.
FROM eclipse-temurin:21.0.13_9-jre

ARG GRAPHHOPPER_VERSION=11.0
WORKDIR /graphhopper
ADD https://github.com/graphhopper/graphhopper/releases/download/${GRAPHHOPPER_VERSION}/graphhopper-web-${GRAPHHOPPER_VERSION}.jar graphhopper-web.jar
COPY config.yml config.yml
COPY entrypoint.sh entrypoint.sh
RUN chmod 0755 entrypoint.sh

# Importul pentru România (cu LM pe patru profiluri) are nevoie de memorie; se poate schimba.
ENV JAVA_OPTS="-Xmx4g"

EXPOSE 8989
ENTRYPOINT ["/graphhopper/entrypoint.sh"]
CMD ["server"]
