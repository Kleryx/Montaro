# GraphHopper pentru rutare. Configurarea completă vine în #107.
FROM eclipse-temurin:21.0.13_9-jre

ARG GRAPHHOPPER_VERSION=11.0
WORKDIR /graphhopper
ADD https://github.com/graphhopper/graphhopper/releases/download/${GRAPHHOPPER_VERSION}/graphhopper-web-${GRAPHHOPPER_VERSION}.jar graphhopper-web.jar
COPY config.yml config.yml

EXPOSE 8989
CMD ["java", "-Xmx2g", "-jar", "graphhopper-web.jar", "server", "config.yml"]
